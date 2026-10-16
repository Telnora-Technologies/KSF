import { createApi } from '@reduxjs/toolkit/query/react';
// `apiClient` is dynamically imported inside `axiosBaseQuery` to avoid circular imports
import {
  User,
  UserRole,
  AppNotification,
  Workforce,
  Department,
  Location,
  Organization,
  NewOrganizationPayload,
  UpdateOrganizationPayload,
  WorkforceIdSlot,
  WorkforceIdAssignment,
  RevokeWorkforceIdPayload,
  NewWorkforcePayload,
  UpdateWorkforcePayload,
  NewDepartmentPayload,
  UpdateDepartmentPayload,
  NewLocationPayload,
  TrainingMaterial,
  CreateTrainingMaterialRequest,
  AuditLog,
  Incident,
  RecurringRiskReport,
  CreateIncidentPayload,
  CloseIncidentPayload,
  UpdateIncidentStatusPayload,
  ParkingZone,
  ParkingAssignment,
  AssignParkingZonePayload,
  LostFoundItem,
  CreateLostFoundPayload,
  Vehicle,
  UpdateParkingZoneCapacityPayload,
  SetParkingZoneOpenPayload,
  CreateParkingZonePayload,
  ZoneOfficerAssignment,
  ParkingRecord,
  RecordTrafficParkingPayload,
  UpdateParkingStatusPayload,
  Shift,
  AssignShiftPayload,
  BlacklistEntry,
  AddToBlacklistPayload,
  UpdateBlacklistPayload,
  BlacklistCheck,
  Broadcast,
  BroadcastReceipt,
  PlateCheckResponse,
  TransportProgram,
  TransportRoute,
  CreateTransportRoutePayload,
  RouteConductorAssignment,
  TransportTeamGroup,
  ProgramStaffMember,
  TransportVehicle,
  VehicleAssignment,
  RouteDetailData,
  CoordinatorAssignedRoute,
  SubmitCoordinatorDataPayload,
  TransportAlert,
  CreateAlertPayload,
  ResolveAlertPayload,
  DashboardOverview,
  OrgComplianceSummary,
  VehicleHistoryView,
  CreateProgramPayload,
  CreateTransportVehiclePayload,
  AssignVehiclePayload,
  TransportOperationsLog,
  TransportProgramStatus,
  TransportRouteStatus,
  TransportMessage,
  VehicleRequest,
  CreateVehicleRequestPayload,
  FulfillVehicleRequestPayload,
  ConductorReportPayload,
  ChatParticipant,
  ChatConversation,
  ChatMessage,
  CreateDirectChatPayload,
  CreateGroupChatPayload,
  SendChatMessagePayload,
  NewUserPayload,
  ChangePasswordPayload,
  NewOperationPayload,
  UpdateOperationPayload,
  NewZonePayload,
  Role,
  Zone,
  Operation,
  OperationReport,
  LocationHistoryEntry,
  LeadershipGroup,
  OversightTeams,
  ZoneLog,
  AttendanceRecord,
  AttendanceStatus,
  AttendanceCheckPayload,
  OperationMapData,
  NearestResponders,
  OperationTrail,
  FoundPerson,
  RoutineCheck,
  CreateRoutineCheckPayload,
  RoutineCheckRequest,
  RoutineCheckAskOption,
  CreateRoutineCheckRequestPayload,
  GuideMe,
  TutorLessonSummary,
  TutorLessonView,
  TutorActiveView,
  TutorAnswerResult,
  TutorNext,
  TutorHistoryItem,
  TutorAdvanceAction,
  GuideTopic,
  GuideAskResult,
  PurgeSummary,
  AssistantRequest,
  AnalyticsOverview,
  CheckInPhoneStatus,
  AnalyticsParams,
  InventoryItem,
  InventoryPurchase,
  InventoryPerson,
  InventoryPersonView,
  HandOutOptions,
  InventoryResult,
  InventoryAttention,
  InventoryRequest,
  EquipmentRequestOptions,
  InventoryHolder,
  InventoryReadiness,
  SecBrief, SecHit, SecPerson, SecUser, SecPersonAttendance, SecOpAttSummary, SecOpChoice, SecOpAttendance, SecRollSummary, SecRollCallView, SecRollIn, SecAttStatus, SecMeeting, SecMeetingIn, SecMeetingEdit, SecMeetingEditResult, SecClashResult, SecMinutesResult, SecMinute, SecMinuteView, SecAction, SecMatter, SecMatterView,
  SecTemplate, SecDocument, SecDocIn, SecNotice, SecReaders, SecRegisterEntry, SecRegisterIn, SecLibraryItem, SecOperationFile, SecSummary, SecMyLetters, SecMyLetterFull, SecAudienceSummary,
  AssistantResponse,
  Chart, InsightsMetric, InsightsQuery,
  Finding, FindingsList, FindingsSummary, FindingsRunResult,
  CheckState, CheckSetBody, MorningSummary, DigestState,
} from '../../types';

import { Alert } from 'react-native';
import { sessionExpired, passwordChangeRequired } from './authSlice';
import { isPasswordChangeRefusal } from '../../utils/entryRoute';
import { askWhichOperation, REFUSAL_SHOWN_FLAG } from '../../utils/operationChoice';
import { eventDateStringToLocalDate } from '../../utils/eventDate';
import { FALLBACK_AVATAR_URL } from '../../utils/userAvatar';

// Bulk user import (CSV) result — one entry per row
export interface BulkImportRowResult {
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

// Bulk blacklist import (CSV) result — one entry per row.
export interface BlacklistBulkImportRowResult {
  row: number;
  name: string;
  success: boolean;
  error?: string;
  entry_id?: number;
}

// A CSV upload (user import or workforce/ID assignment) runs in the
// background on the server — the upload call just returns this job
// immediately, and the screen polls it until status leaves "processing".
export interface BulkImportJob {
  id: number;
  job_type: string;
  status: 'processing' | 'completed' | 'failed';
  total: number;
  processed: number;
  success_count: number;
  failed_count: number;
  error?: string;
  results?: any;
}

// Badge Types
export interface Badge {
  id: number;
  badge_number: string;
  first_name: string;
  last_name: string;
  contact: string;
  company: string;
  role: string;
  photo?: string;
  area_access: string[];
  start_time: string;
  end_time: string;
  status: 'active' | 'expired' | 'revoked' | 'lost' | 'inactive';
  created_at: string;
  updated_at: string;
}

// Access types for entry badges
export type BadgeAccessType = 'visitor' | 'contractor' | 'vendor' | 'temporary' | 'emergency';

export interface CreateBadgePayload {
  first_name: string;
  last_name: string;
  contact_number: string;
  access_type: BadgeAccessType;
  photo: string; // base64 encoded (required)
  // Optional personal identity fields
  prefix?: string;
  middle_name?: string;
  aliases?: string;
  suffix?: string;
  // Optional contact & demographics
  email?: string;
  address?: string;
  state_of_origin?: string;
  lga?: string;
  gender?: string;
  marital_status?: string;
  // Optional family & membership
  has_children?: boolean;
  number_of_children?: number;
  membership_status?: string;
  year_joined?: number;
  department_unit_affiliation?: string;
  // Optional hospitality & assistance
  hospitality_needs?: string;
  personal_assistant_name?: string;
  personal_assistant_number?: string;
  personal_assistant_address?: string;
  // Optional emergency contact
  emergency_contact_name?: string;
  emergency_contact_relationship?: string;
  emergency_contact_number?: string;
  // Optional privileges
  parking_privileges?: string;
  privileged_seating_position?: boolean;
  motorcade?: boolean;
  number_of_cars_in_motorcade?: number;
  plate_number_of_priority_car?: string;
  // Other optional fields
  expires_at?: string; // ISO 8601 format
  notes?: string;
}

export interface UpdateBadgePayload {
  id: number;
  first_name?: string;
  last_name?: string;
  contact_number?: string;
  access_type?: BadgeAccessType;
  photo?: string;
  prefix?: string;
  middle_name?: string;
  aliases?: string;
  suffix?: string;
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
  expires_at?: string;
  notes?: string;
}

export interface BadgeActivity {
  id: number;
  badge_id: number;
  action: string;
  performed_by: string;
  timestamp: string;
}

// VIP Pass Types
export interface VipPass {
  id: number;
  pass_number: string;
  first_name: string;
  last_name: string;
  contact: string;
  photo?: string;
  access_level: 'VIP' | 'SPECIAL' | 'ALL_ACCESS';
  area_access: string[];
  start_time: string;
  end_time: string;
  sponsor?: string;
  status: 'active' | 'expired' | 'revoked' | 'suspended' | 'lost' | 'inactive';
  created_at: string;
  updated_at: string;
}

// VIP Member Types — the simple permanent directory + check-in/check-out
// system, replacing the pass-number/expiry/lost-pass workflow above.
export interface VipMember {
  id: number;
  first_name: string;
  last_name: string;
  title?: string;
  contact?: string;
  photo?: string;
  flagged: boolean;
  flag_reason?: string;
  present: boolean;
  current_visit_id?: number;
  created_at: string;
  updated_at: string;
  created_by?: { id: number; firstname: string; lastname: string };
}

export interface CreateVipMemberPayload {
  first_name: string;
  last_name: string;
  title?: string;
  contact?: string;
  photo?: string;
}

export interface VipVisit {
  id: number;
  vip_member_id: number;
  vip_member?: VipMember;
  check_in_time: string;
  check_out_time?: string;
  checked_in_by?: { id: number; firstname: string; lastname: string };
  checked_out_by?: { id: number; firstname: string; lastname: string };
}

export interface VipVisitSummary {
  vip_member_id: number;
  first_name: string;
  last_name: string;
  title?: string;
  present: boolean;
  visit_count: number;
  last_check_in?: string;
  last_check_out?: string;
}

export interface CreateVipPassPayload {
  first_name: string;
  last_name: string;
  contact_number: string;
  photo: string; // base64 encoded (required)
  // Optional personal identity fields
  prefix?: string;
  middle_name?: string;
  aliases?: string;
  suffix?: string;
  // Optional contact & demographics
  email?: string;
  address?: string;
  state_of_origin?: string;
  lga?: string;
  gender?: string;
  marital_status?: string;
  // Optional family & membership
  has_children?: boolean;
  number_of_children?: number;
  membership_status?: string;
  year_joined?: number;
  department_unit_affiliation?: string;
  // Optional hospitality & assistance
  hospitality_needs?: string;
  personal_assistant_name?: string;
  personal_assistant_number?: string;
  personal_assistant_address?: string;
  // Optional emergency contact
  emergency_contact_name?: string;
  emergency_contact_relationship?: string;
  emergency_contact_number?: string;
  // Optional privileges
  parking_privileges?: string;
  privileged_seating_position?: boolean;
  motorcade?: boolean;
  number_of_cars_in_motorcade?: number;
  plate_number_of_priority_car?: string;
  // Other optional fields
  expires_at?: string; // ISO 8601 format
  notes?: string;
  allowed_areas?: string; // Comma-separated list of allowed areas
}

// Performance Types
export interface PerformanceMember {
  id: number;
  user_id: number;
  user_name: string;
  total_shifts: number;
  completed_shifts: number;
  attendance_rate: number;
  incidents_reported: number;
  response_time_avg: number;
  performance_score: number;
  period: string;
}

// VIP Vehicle Types
export interface VipVehicle {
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

export interface CreateVipVehiclePayload {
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

export interface UpdateVipVehiclePayload extends Partial<CreateVipVehiclePayload> {
  id: number;
}

export interface VipVehicleActivity {
  id: number;
  vehicle_id: number;
  activity_type: 'entry' | 'exit' | 'registered' | 'updated' | 'blocked' | 'unblocked';
  gate?: string;
  performed_by_id: number;
  notes?: string;
  location?: string;
  created_at: string;
}

export interface MarkVehicleEntryExitPayload {
  gate?: string;
  notes?: string;
  location?: string;
}

// Lost Pass Request Types
export interface LostPassRequest {
  id: number;
  pass_type: 'badge' | 'vip_pass';
  pass_number: string;
  lost_date: string;
  lost_location?: string;
  description?: string;
  contact_info: string;
  status: 'pending' | 'approved' | 'rejected' | 'resolved';
  requested_by: number;
  requester_name?: string;
  created_at: string;
  updated_at: string;
  resolved_at?: string;
  resolution_notes?: string;
  replacement_pass_number?: string;
}

export interface CreateLostPassRequestPayload {
  pass_type: 'badge' | 'vip_pass';
  pass_number: string;
  lost_date: string;
  lost_location?: string;
  description?: string;
  contact_info: string;
}

export interface ApproveLostPassRequestPayload {
  notes?: string;
}

export interface RejectLostPassRequestPayload {
  reason: string;
}

export interface ResolveLostPassRequestPayload {
  resolution_notes?: string;
  replacement_pass_number?: string;
}

// Add this interface for the broadcast payload
export interface BroadcastTargetPayload {
  user_id?: number;
  team_leads_only?: boolean;
  role_name?: string;
  operation_id?: number;
}

export interface NewBroadcastPayload {
  title: string;
  type: 'text' | 'audio' | 'emergency';
  message: string;
  targets?: BroadcastTargetPayload[];
}

// Crowd Control's atomic report+notify payload — replaces the separate
// reportIncident + createBroadcast calls with one request that creates the
// incident and fires the selected notifications server-side.
export interface CrowdControlReportPayload {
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
}

// Adapter: use the existing axios instance so RTK Query shares the same client
const axiosBaseQuery = async (args: any, api: any, extraOptions: any) => {
  try {
    const { apiClient } = await import('../../api');
    const { url, method = 'GET', body, params, headers } = typeof args === 'string' ? { url: args } : args;
    const response = await apiClient.request({ url, method, data: body ?? args.data, params, headers });
    return { data: response.data };
  } catch (err: any) {
    return { error: { status: err.response?.status, data: err.response?.data || err.message } };
  }
};

// Shared by getUsers and searchUsers so both endpoints map the raw API user
// shape to the frontend `User` type identically — extracted rather than
// duplicated when searchUsers was added.
const mapApiUserToUser = (apiUser: any): User => {
  const primaryRole =
    apiUser.roles && apiUser.roles.length > 0
      ? apiUser.roles[0].role.name.toLowerCase().replace(/\s+/g, '_')
      : null;

  return {
    id: apiUser.id.toString(),
    // H3: firstname+lastname both blank used to silently produce a single
    // space (still "truthy", so the `||` never caught it) - the user's row
    // just showed a gap where a name should be, everywhere this shared
    // mapper feeds a screen (Users list, audit log picker, Gideon dropdown,
    // shift availability). Falls back to the username, then a clear label,
    // matching the same fallback the backend's own AuditName() already uses.
    name: apiUser.name?.trim()
      || `${apiUser.firstname || ''} ${apiUser.lastname || ''}`.trim()
      || apiUser.user_name
      || `Unnamed user #${apiUser.id}`,
    role: primaryRole as UserRole,
    roles: (apiUser.roles || []).map((r: any) =>
      r.role?.name?.toLowerCase().replace(/\s+/g, '_')
    ).filter(Boolean) as UserRole[],
    avatar: apiUser.avatar || apiUser.photo || FALLBACK_AVATAR_URL,
    details: apiUser.details || apiUser.user_name,
    contact: apiUser.contact,
    photo: apiUser.photo,
    firstname: apiUser.firstname,
    lastname: apiUser.lastname,
    email: apiUser.email,
    rank: apiUser.rank,
    status: apiUser.status,
    last_login: apiUser.last_login,
  };
};

// Shared by getOperations and getOperationsForExport so both endpoints map
// the raw API operation shape to the frontend `Operation` type identically.
const mapApiOperationToOperation = (op: any): Operation => ({
  id: op.id.toString(),
  title: op.title || op.name,
  venue_latitude: op.venue_latitude ?? null,
  venue_longitude: op.venue_longitude ?? null,
  venue_radius_m: op.venue_radius_m ?? null,
  event_date_raw: op.event_date,
  // event_date is a bare "YYYY-MM-DD" with no time of day - read it as the
  // literal calendar day it is, never as a UTC instant (that parsing would
  // display the PREVIOUS day for anyone west of UTC, always, not just near
  // midnight). No fabricated "time" either - operations don't have one.
  date: op.date || (eventDateStringToLocalDate(op.event_date)?.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }) ?? ''),
  // C14a: a real start/end time now exists — show it instead of the always-
  // blank op.time this used to read (the backend never sent that field).
  time: formatOperationTimeRange(op.start_time, op.end_time),
  start_time: op.start_time || undefined,
  end_time: op.end_time || undefined,
  end_date: op.end_date || null,
  location: op.location || op.venue,
  gideon: op.gideon_id
    ? (op.gideon ? `${op.gideon.firstname} ${op.gideon.lastname}` : `Gideon #${op.gideon_id}`)
    : 'Not Assigned',
  gideon_id: op.gideon_id || null,
  status:
    op.status === 'scheduled' ? 'Scheduled' : op.status === 'pending' ? 'Standby' :
    op.status === 'completed' ? 'Completed' :
    op.status === 'archived' ? 'Archived' :
    op.status === 'cancelled' ? 'Cancelled' : 'Active',
  status_raw: op.status,
  // C8b: was always "1 if there's a Gideon, else 0" - a placeholder, not a
  // real headcount. Now a real batch-computed count (see
  // usecase.attachPersonnelAndCheckinCounts on the backend).
  personnel: op.personnelCount || 0,
  incidents: op.incidentCount || 0,
  checkins: op.checkinCount || 0,
  event_summary: op.event_summary || null,
  created_at: op.created_at,
});

// C14a: renders a "HH:MM" pair as "18:00 - 22:00", just the start time as
// "18:00", or '' if neither is set (an operation created before this fix,
// still not edited). Values are shown exactly as entered — they're a plain
// 24-hour wall-clock string with no timezone attached, same convention the
// date already uses.
const formatOperationTimeRange = (startTime?: string, endTime?: string): string => {
  if (startTime && endTime) return `${startTime} - ${endTime}`;
  return startTime || '';
};

// Filing a report (POST incident, POST crowd_control/report) links it to an
// operation through the reporter's roster. Someone on more than one active
// operation must say which; the server verifies the choice against the roster.
const isReportFiling = (args: any): boolean => {
  if (!args || typeof args === 'string') return false;
  if (String(args.method || 'GET').toUpperCase() !== 'POST' || !args.url) return false;
  const path = String(args.url).split('?')[0];
  return path === 'incident' || path === 'crowd_control/report';
};

const withOperationChoice = async (
  args: any,
  api: any,
  extraOptions: any,
): Promise<{ args: any; cancelled: boolean }> => {
  if (!isReportFiling(args)) return { args, cancelled: false };
  const body = args.body;
  if (!body || typeof body !== 'object' || body.operation_id != null) return { args, cancelled: false };

  const mine: any = await axiosBaseQuery({ url: 'incident/my-operations', method: 'GET' }, api, extraOptions);
  const options = Array.isArray(mine?.data?.data) ? mine.data.data : [];
  if (options.length < 2) return { args, cancelled: false };

  // Pick an operation or cancel — a report is never sent without one.
  const chosen = await askWhichOperation(options);
  if (chosen === null) return { args, cancelled: true };
  return { args: { ...args, body: { ...body, operation_id: chosen } }, cancelled: false };
};

const baseQueryWithReauth = async (args: any, api: any, extraOptions: any) => {
  const prepared = await withOperationChoice(args, api, extraOptions);
  if (prepared.cancelled) {
    return { error: { status: 'CANCELLED', data: { message: 'Report not sent — no operation was selected.' } } };
  }
  const result = await axiosBaseQuery(prepared.args, api, extraOptions);
  // No operation, no report: when the server refuses a report (not on an
  // operation, no operation active, or one not chosen) say why, in the
  // server's own words — several report screens only show a generic failure.
  if (isReportFiling(prepared.args) && result.error && result.error.status === 400) {
    const errorData = (result.error.data as any) || {};
    const reason = errorData.message;
    if (reason) {
      Alert.alert('Report not sent', String(reason));
      // Tell the screen it has been explained, so it doesn't add its own popup.
      result.error = { ...result.error, data: { ...errorData, [REFUSAL_SHOWN_FLAG]: true } };
    }
  }
  // A pending forced password change: the server answers 403 to everything else. Send
  // the person to the screen where they choose one, instead of a wall of error messages.
  if (result.error && isPasswordChangeRefusal(result.error.status, (result.error.data as any)?.message)) {
    api.dispatch(passwordChangeRequired());
  }
  if (result.error && result.error.status === 401) {
    api.dispatch(sessionExpired());
    // sessionExpired() only clears Redux state — the axios client's cached JWT
    // (module-level, independent of Redux) must be cleared separately or a
    // request already in flight can still carry the old token.
    const { clearAuthToken } = await import('../../api');
    clearAuthToken();
  }
  return result;
};

export const apiSlice = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  keepUnusedDataFor: 300,
  // Screens used to only get fresh data on first open — nothing refetched by
  // itself when the phone came back to the foreground, so a person watching
  // a screen could sit looking at stale data until they pulled to refresh.
  // These two are the defaults every query gets unless it opts out; the
  // actual "did the app just come back" signal is wired in store.ts (see
  // installFocusRefetch — React Native has no 'visibilitychange' event, so
  // this needs the AppState-based setupListeners handler, not the plain
  // defaults, which do nothing on the phone).
  refetchOnFocus: true,
  refetchOnReconnect: true,
  tagTypes: [
    'Insights',
    'Findings',
    'Inventory',
    'Secretariat',
    'Attendance',
    'RoutineCheck',
    'User',
    'Users',
    'Operation',
    'Zone',
    'Role',
    'Notification',
    'Broadcast',
    'SystemSettings',
    'Workforce',
    'Department',
    'Region',
    'Organization',
    'WorkforceIdSlot',
    'Trainings',
    'AuditLogs',
    'ParkingZone',
    'ParkingAssignment',
    'ParkingRecord',
    'Incident',
    'LostFound',
    'Vehicle',
    'Shift',
    'Escalation',
    'Blacklist',
    'TransportProgram',
    'TransportRoute',
    'TransportVehicle',
    'TransportAlert',
    'VehicleAssignment',
    'VehicleRequest',
    'ReturnTransport',
    'TransportDashboard',
    'Badge',
    'Performance',
    'LostPassRequest',
    'VipVehicle',
    'QRFIncident',
    'Chat',
    'SpecialRole',
    'Tutor',
    'Guide',
  ],
  endpoints: (builder) => ({
        getDashboardStats: builder.query<{ total_users: number; total_other_users: number; total_audits: number; audits_last_7_days: number; users_by_role: Record<string, number> }, void>({
      query: () => 'admin/analytics',
      transformResponse: (response: { data: any }) => response.data,
      // Object-form {type,id:'LIST'} tags, matching what Users/Operation/
      // Incident create/update/delete mutations actually invalidate — the
      // previous bare string tags never matched those, so the dashboard's
      // counts never refreshed after creating/closing an incident or
      // operation.
      providesTags: [
        { type: 'Users', id: 'LIST' },
        { type: 'Operation', id: 'LIST' },
        { type: 'Incident', id: 'LIST' },
      ],
    }),
    
    updateUserPhoto: builder.mutation<any, string>({
      query: (photo) => ({
        url: 'user/photo',
        method: 'PATCH',
        body: { photo },
      }),
      invalidatesTags: ['Users', 'User'],
    }),
    uploadWorkforceCsv: builder.mutation<BulkImportJob, FormData>({
      query: (formData) => ({
        url: 'workforce/upload',
        method: 'POST',
        body: formData,
      }),
      transformResponse: (response: { data: BulkImportJob }) => response.data,
      // The job hasn't produced any workforce rows yet at this point — the
      // list is only actually stale once the background job completes, so
      // invalidation happens from getWorkforceUploadJob's polling instead.
    }),
    // Poll a workforce CSV upload job until it leaves "processing". The
    // screen is responsible for refetching the Workforce/WorkforceIdSlot
    // lists once status is "completed" — this query only reports progress.
    getWorkforceUploadJob: builder.query<BulkImportJob, number>({
      query: (jobId) => `workforce/upload/${jobId}`,
      transformResponse: (response: { data: BulkImportJob }) => response.data,
    }),
    // --- USER COUNTERS & ACTIVITY LOGS ---
        getUserCounts: builder.query<{
          total: number;
          by_role: Record<string, number>;
          by_department: Record<string, number>;
        }, void>({
          query: () => 'admin/users/count',
          transformResponse: (response: { success: boolean; data: any }) => response.data,
          // Matches the {type,id:'LIST'} tag Users mutations invalidate —
          // the bare tag never matched, so this fallback count (used by
          // DashboardScreen when getDashboardStats hasn't loaded yet) never
          // refreshed after a user was created/updated/deleted.
          providesTags: [{ type: 'Users', id: 'LIST' }],
        }),

    // USERS ---
    getUsers: builder.query<User[], void>({
      query: () => 'admin/users',
      transformResponse: (response: { data: any[] }) => (response.data || []).map(mapApiUserToUser),
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Users' as const, id })), { type: 'Users', id: 'LIST' }]
          : [{ type: 'Users', id: 'LIST' }],
    }),
    // Admin-wide personnel export — same data/shape as getUsers above (same
    // backend usecase, same scoping), but hits the dedicated /export route
    // so the server also records an audit line. Used by ExportPersonnelScreen
    // instead of getUsers so every personnel export leaves a permanent trail.
    getUsersForExport: builder.query<User[], void>({
      query: () => 'admin/users/export',
      transformResponse: (response: { data: any[] }) => (response.data || []).map(mapApiUserToUser),
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Users' as const, id })), { type: 'Users', id: 'LIST' }]
          : [{ type: 'Users', id: 'LIST' }],
    }),
    // Paginated counterpart to getUsers — see the backend's SearchUsers
    // usecase for why this is a separate endpoint rather than adding params
    // to getUsers (which many pickers rely on returning a flat, full list).
    searchUsers: builder.query<{ users: User[]; total: number }, { page?: number; limit?: number; search?: string } | void>({
      query: (params) => {
        const p = params || {};
        const qs = new URLSearchParams();
        if (p.page) qs.set('page', String(p.page));
        if (p.limit) qs.set('limit', String(p.limit));
        if (p.search) qs.set('search', p.search);
        const query = qs.toString();
        return `admin/users/search${query ? `?${query}` : ''}`;
      },
      transformResponse: (response: { data: { users: any[]; total: number } }) => ({
        users: (response.data?.users || []).map(mapApiUserToUser),
        total: response.data?.total || 0,
      }),
      providesTags: [{ type: 'Users', id: 'LIST' }],
    }),

    getChatUsers: builder.query<ChatParticipant[], void>({
      query: () => 'chat/users',
      transformResponse: (response: any) => {
        const responseData = response?.data;
        if (!responseData) {
          console.error('No data in chat users response:', response);
          return [];
        }
        // The API returns { success, data, message, ... } structure
        const apiUsers = (responseData.data || responseData) as any[];
        if (!Array.isArray(apiUsers)) {
          console.error('Users is not an array:', apiUsers);
          return [];
        }
        return apiUsers.map((user: any): ChatParticipant => ({
          id: Number(user.id),
          name: user.name,
          user_name: user.user_name,
          avatar: user.avatar || FALLBACK_AVATAR_URL,
          roles: (user.roles || []) as UserRole[],
        }));
      },
      providesTags: ['Chat'],
    }),

    getChatConversations: builder.query<ChatConversation[], void>({
      query: () => 'chat/conversations',
      transformResponse: (response: any) => {
        const responseData = response?.data;
        if (!responseData) {
          console.error('No data in response:', response);
          return [];
        }
        // The API returns { success, data, message, ... } structure
        const conversations = (responseData.data || responseData) as any[];
        if (!Array.isArray(conversations)) {
          console.error('Conversations is not an array:', conversations, 'Type:', typeof conversations);
          return [];
        }
        return conversations.map((conversation: any): ChatConversation => ({
          id: Number(conversation.id),
          type: conversation.type,
          name: conversation.name,
          created_at: conversation.created_at,
          updated_at: conversation.updated_at,
          last_message_at: conversation.last_message_at,
          unread_count: Number(conversation.unread_count || 0),
          last_read_at: conversation.last_read_at,
          members: (conversation.members || []).map((member: any): ChatParticipant => ({
            id: Number(member.id),
            name: member.name,
            user_name: member.user_name,
            avatar: member.avatar || FALLBACK_AVATAR_URL,
            roles: (member.roles || []) as UserRole[],
          })),
          last_message: conversation.last_message
            ? {
                id: Number(conversation.last_message.id),
                created_at: conversation.last_message.created_at,
                updated_at: conversation.last_message.updated_at,
                conversation_id: Number(conversation.last_message.conversation_id),
                sender_id: Number(conversation.last_message.sender_id),
                sender: conversation.last_message.sender
                  ? {
                      id: Number(conversation.last_message.sender.id),
                      name: `${conversation.last_message.sender.firstname || ''} ${conversation.last_message.sender.lastname || ''}`.trim(),
                      user_name: conversation.last_message.sender.user_name,
                      avatar: conversation.last_message.sender.photo || FALLBACK_AVATAR_URL,
                      roles: [],
                    }
                  : undefined,
                message: conversation.last_message.message,
              }
            : undefined,
        }));
      },
      providesTags: ['Chat'],
    }),

    createDirectChat: builder.mutation<ChatConversation, CreateDirectChatPayload>({
      query: (payload) => ({
        url: 'chat/direct',
        method: 'POST',
        body: payload,
      }),
      transformResponse: (response: any) => {
        const result = response?.data?.data || response?.data;
        return result;
      },
      invalidatesTags: ['Chat'],
    }),

    createGroupChat: builder.mutation<ChatConversation, CreateGroupChatPayload>({
      query: (payload) => ({
        url: 'chat/groups',
        method: 'POST',
        body: payload,
      }),
      transformResponse: (response: any) => {
        const result = response?.data?.data || response?.data;
        return result;
      },
      invalidatesTags: ['Chat'],
    }),

     getChatMessages: builder.query<ChatMessage[], number>({
      query: (conversationId) => `chat/conversations/${conversationId}/messages`,
      transformResponse: (response: any) => {
        const responseData = response?.data;
        if (!responseData) {
          console.error('No data in messages response:', response);
          return [];
        }
        // The API returns { success, data, message, ... } structure
        const messages = (responseData.data || responseData) as any[];
        if (!Array.isArray(messages)) {
          console.error('Messages is not an array:', messages, 'Type:', typeof messages);
          return [];
        }
        return messages.map((message: any): ChatMessage => ({
          id: Number(message.id),
          created_at: message.created_at,
          updated_at: message.updated_at,
          conversation_id: Number(message.conversation_id),
          sender_id: Number(message.sender_id),
          sender: message.sender
            ? {
                id: Number(message.sender.id),
                name: `${message.sender.firstname || ''} ${message.sender.lastname || ''}`.trim(),
                user_name: message.sender.user_name,
                avatar: message.sender.photo || FALLBACK_AVATAR_URL,
                roles: [],
              }
            : undefined,
          message: message.message,
          // "Seen" details (own messages only; absent on others' messages and from older servers).
          seen_count: message.seen_count != null ? Number(message.seen_count) : undefined,
          seen_total: message.seen_total != null ? Number(message.seen_total) : undefined,
          seen_by: Array.isArray(message.seen_by)
            ? message.seen_by.map((p: any) => ({ user_id: Number(p.user_id), name: p.name || '', seen_at: p.seen_at }))
            : undefined,
          not_seen_by: Array.isArray(message.not_seen_by)
            ? message.not_seen_by.map((p: any) => ({ user_id: Number(p.user_id), name: p.name || '' }))
            : undefined,
        }));
      },
      providesTags: (result, error, conversationId) => [{ type: 'Chat', id: `MESSAGES_${conversationId}` }],
    }),

    sendChatMessage: builder.mutation<ChatMessage, SendChatMessagePayload>({
      query: ({ conversation_id, message }) => ({
        url: `chat/conversations/${conversation_id}/messages`,
        method: 'POST',
        body: { message },
      }),
      transformResponse: (response: any) => response?.data?.data || response?.data,
      invalidatesTags: (result, error, { conversation_id }) => ['Chat', { type: 'Chat', id: `MESSAGES_${conversation_id}` }],
    }),

    markChatConversationRead: builder.mutation<{ success: boolean }, number>({
      query: (conversationId) => ({
        url: `chat/conversations/${conversationId}/read`,
        method: 'POST',
      }),
      transformResponse: (response: any) => ({ success: response?.data?.success ?? true }),
      invalidatesTags: ['Chat'],
    }),

    // Removes a chat from the signed-in person's OWN list only; nobody else's copy changes.
    deleteChatConversation: builder.mutation<{ success: boolean }, number>({
      query: (conversationId) => ({
        url: `chat/conversations/${conversationId}`,
        method: 'DELETE',
      }),
      transformResponse: (response: any) => ({ success: response?.data?.success ?? true }),
      invalidatesTags: ['Chat'],
    }),

    // mmmm
    createUser: builder.mutation<any, NewUserPayload>({
      query: (newUser) => ({
        url: 'admin/register',
        method: 'POST',
        body: newUser,
      }),
      // getUsers/searchUsers provide 'Users' (plural) tags — this used to
      // invalidate the singular 'User' tag, a distinct tag type that never
      // matched, so the Users list never refetched after a create.
      invalidatesTags: [{ type: 'Users', id: 'LIST' }],
    }),

    deleteUser: builder.mutation<{ success: boolean; message: string }, number | string>({
      query: (userId) => ({
        url: `admin/users/${userId}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'Users', id: 'LIST' }],
    }),

    // Admin only. Returns a temporary password, shown once; the person must
    // choose their own at next sign-in and every session they have is ended.
    resetUserPassword: builder.mutation<{ temp_password: string }, number | string>({
      query: (userId) => ({
        url: `admin/users/${userId}/reset-password`,
        method: 'POST',
      }),
      transformResponse: (response: { data: { temp_password: string } }) => response.data,
      invalidatesTags: [{ type: 'Users', id: 'LIST' }],
    }),

    updateUser: builder.mutation<User, { id: number; userData: Partial<NewUserPayload> }>({
      query: ({ id, userData }) => ({
        url: `admin/users/${id}`,
        method: 'PATCH',
        body: userData,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Users', id },
        { type: 'Users', id: 'LIST' },
        'User'
      ],
    }),

    logoutUser: builder.mutation<void, void>({
      query: () => ({
        url: 'auth/logout',
        method: 'POST',
      }),
    }),

    changePassword: builder.mutation<{ success: boolean; message: string }, ChangePasswordPayload>({
      query: (payload) => ({
        url: 'user/password',
        method: 'PATCH',
        body: payload,
      }),
    }),


    uploadUsersCsv: builder.mutation<BulkImportJob, FormData>({
        query: (formData) => ({
            url: 'admin/register/bulk',
            method: 'POST',
            body: formData,
            headers: {
                'Content-Type': 'multipart/form-data',
            },
        }),
        transformResponse: (response: { data: BulkImportJob }) => response.data,
        // Accounts don't exist yet at this point — the list is only
        // actually stale once the background job completes, so the screen
        // refetches the Users list itself once getBulkUserImportJob
        // reports status "completed" rather than invalidating here.
    }),
    // Poll a user-import job until it leaves "processing".
    getBulkUserImportJob: builder.query<BulkImportJob, number>({
      query: (jobId) => `admin/register/bulk/${jobId}`,
      transformResponse: (response: { data: BulkImportJob }) => response.data,
    }),

    // BADGES ---

    // VIP PASSES ---




    // VIP MEMBERS (directory + check-in/check-out) ---
    createVipMember: builder.mutation<VipMember, CreateVipMemberPayload>({
      query: (payload) => ({
        url: 'access_control/vip-members',
        method: 'POST',
        body: payload,
      }),
      // Every sibling VipMember read endpoint unwraps the {success, data,
      // message} envelope - this one didn't, so the merged VIP form's
      // `member.id` (used to link the vehicle it just created) was always
      // undefined, silently dropping vip_member_id from the vehicle payload.
      transformResponse: (response: { data: VipMember }) => response.data,
      invalidatesTags: [{ type: 'Badge', id: 'LIST' }],
    }),

    getVipMembers: builder.query<VipMember[], void>({
      query: () => 'access_control/vip-members',
      transformResponse: (response: { data: VipMember[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Badge' as const, id })), { type: 'Badge', id: 'LIST' }]
          : [{ type: 'Badge', id: 'LIST' }],
    }),

    getVipMemberById: builder.query<VipMember, number>({
      query: (id) => `access_control/vip-members/${id}`,
      transformResponse: (response: { data: VipMember }) => response.data,
      providesTags: (result, error, id) => [{ type: 'Badge', id }],
    }),

    searchVipMembers: builder.query<{ members: VipMember[]; total: number }, { page?: number; limit?: number; search?: string } | void>({
      query: (params) => {
        const p = params || {};
        const qs = new URLSearchParams();
        if (p.page) qs.set('page', String(p.page));
        if (p.limit) qs.set('limit', String(p.limit));
        if (p.search) qs.set('search', p.search);
        const query = qs.toString();
        return `access_control/vip-members/search${query ? `?${query}` : ''}`;
      },
      transformResponse: (response: { data: { vip_members: VipMember[]; total: number } }) => ({
        members: response.data?.vip_members || [],
        total: response.data?.total || 0,
      }),
      providesTags: (result) =>
        result
          ? [...result.members.map(({ id }) => ({ type: 'Badge' as const, id })), { type: 'Badge', id: 'LIST' }]
          : [{ type: 'Badge', id: 'LIST' }],
    }),

    updateVipMember: builder.mutation<VipMember, { id: number; payload: Partial<CreateVipMemberPayload> }>({
      query: ({ id, payload }) => ({
        url: `access_control/vip-members/${id}`,
        method: 'PUT',
        body: payload,
      }),
      // Same missing unwrap as createVipMember above.
      transformResponse: (response: { data: VipMember }) => response.data,
      invalidatesTags: [{ type: 'Badge', id: 'LIST' }, 'Badge'],
    }),

    deleteVipMember: builder.mutation<void, number>({
      query: (id) => ({
        url: `access_control/vip-members/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'Badge', id: 'LIST' }],
    }),

    flagVipMember: builder.mutation<VipMember, { id: number; reason: string }>({
      query: ({ id, reason }) => ({
        url: `access_control/vip-members/${id}/flag`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: [{ type: 'Badge', id: 'LIST' }, 'Badge'],
    }),

    unflagVipMember: builder.mutation<VipMember, number>({
      query: (id) => ({
        url: `access_control/vip-members/${id}/unflag`,
        method: 'POST',
      }),
      invalidatesTags: [{ type: 'Badge', id: 'LIST' }, 'Badge'],
    }),

    checkInVipMember: builder.mutation<VipVisit, number>({
      query: (id) => ({
        url: `access_control/vip-members/${id}/check-in`,
        method: 'POST',
      }),
      // Also invalidate this member's own detail tag and visit-history tag
      // (getVipVisitHistory provides `Badge/VISITS_${id}`) — previously only
      // the list tag was invalidated, so an already-open visit-history view
      // for this VIP never refetched after checking them in.
      invalidatesTags: (result, error, id) => [
        { type: 'Badge', id: 'LIST' },
        { type: 'Badge', id },
        { type: 'Badge', id: `VISITS_${id}` },
        { type: 'Badge', id: 'VIP_REPORT' },
      ],
    }),

    checkOutVipMember: builder.mutation<VipVisit, number>({
      query: (id) => ({
        url: `access_control/vip-members/${id}/check-out`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [
        { type: 'Badge', id: 'LIST' },
        { type: 'Badge', id },
        { type: 'Badge', id: `VISITS_${id}` },
        { type: 'Badge', id: 'VIP_REPORT' },
      ],
    }),

    getVipVisitHistory: builder.query<VipVisit[], number>({
      query: (id) => `access_control/vip-members/${id}/visits`,
      transformResponse: (response: { data: VipVisit[] }) => response.data || [],
      providesTags: (result, error, id) => [{ type: 'Badge', id: `VISITS_${id}` }],
    }),

    // The cross-VIP report — visit counts, last visit, current presence —
    // for Admin and M&E, not scoped to any one VIP like the history above.
    getVipVisitReport: builder.query<VipVisitSummary[], void>({
      query: () => 'access_control/vip-members/report',
      transformResponse: (response: { data: VipVisitSummary[] }) => response.data || [],
      providesTags: [{ type: 'Badge', id: 'VIP_REPORT' }],
    }),

    getBadges: builder.query<Badge[], void>({
      query: () => 'access_control/badges',
      transformResponse: (response: { data: Badge[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [
              ...result.map(({ id }) => ({ type: 'Badge' as const, id })),
              { type: 'Badge', id: 'LIST' },
            ]
          : [{ type: 'Badge', id: 'LIST' }],
    }),












    // OPERATIONS ---
    getOperations: builder.query<Operation[], void>({
      query: () => 'operations',
      transformResponse: (response: { data: any[] }) => (response.data || []).map(mapApiOperationToOperation),
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Operation' as const, id })), { type: 'Operation', id: 'LIST' }]
          : [{ type: 'Operation', id: 'LIST' }],
    }),
    // Admin-wide operations export — same data/shape as getOperations above
    // (same backend usecase, same fields), but hits the dedicated /export
    // route so the server also records an audit line (who exported, how many
    // rows). Used by ExportDataScreen instead of getOperations so every
    // operations export leaves a permanent trail.
    getOperationsForExport: builder.query<Operation[], void>({
      query: () => 'operations/export',
      transformResponse: (response: { data: any[] }) => (response.data || []).map(mapApiOperationToOperation),
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Operation' as const, id })), { type: 'Operation', id: 'LIST' }]
          : [{ type: 'Operation', id: 'LIST' }],
    }),
    // Gideon-scoped operations list — /operations is Admin-only, Gideon must
    // use the /gideon/operations endpoint instead.
    getGideonOperations: builder.query<Operation[], void>({
      query: () => 'gideon/operations',
      transformResponse: (response: { data: any[] }) => {
        const apiOperations = response.data || [];
        return apiOperations.map(
          (op: any): Operation => ({
            id: op.id.toString(),
            title: op.title || op.name,
            // See mapApiOperationToOperation above for why this reads the
            // literal calendar day instead of parsing event_date as UTC.
            date: op.date || (eventDateStringToLocalDate(op.event_date)?.toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            }) ?? ''),
            time: formatOperationTimeRange(op.start_time, op.end_time),
            start_time: op.start_time || undefined,
            end_time: op.end_time || undefined,
            end_date: op.end_date || null,
            location: op.location || op.venue,
            gideon: op.gideon_id
              ? (op.gideon ? `${op.gideon.firstname} ${op.gideon.lastname}` : `Gideon #${op.gideon_id}`)
              : 'Not Assigned',
            gideon_id: op.gideon_id || null,
            status:
              op.status === 'scheduled' ? 'Scheduled' : op.status === 'pending' ? 'Standby' :
              op.status === 'completed' ? 'Completed' :
              op.status === 'archived' ? 'Archived' :
              op.status === 'cancelled' ? 'Cancelled' : 'Active',
            status_raw: op.status,
            // C8b: was always "1 if there's a Gideon, else 0" - a placeholder, not a
  // real headcount. Now a real batch-computed count (see
  // usecase.attachPersonnelAndCheckinCounts on the backend).
  personnel: op.personnelCount || 0,
            incidents: op.incidentCount || 0,
            checkins: op.checkinCount || 0,
            event_summary: op.event_summary || null,
          })
        );
      },
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Operation' as const, id })), { type: 'Operation', id: 'GIDEON_LIST' }]
          : [{ type: 'Operation', id: 'GIDEON_LIST' }],
    }),

    sendOperationReport: builder.mutation<any, { operationId: number; narrative: string }>({
      query: ({ operationId, narrative }) => ({
        url: `gideon/operations/${operationId}/report`,
        method: 'POST',
        body: { narrative },
      }),
      invalidatesTags: (result, error, { operationId }) => [
        { type: 'Operation', id: operationId },
        { type: 'Operation', id: 'GIDEON_LIST' },
      ],
    }),

    searchOperations: builder.query<{ operations: Operation[]; total: number }, { name?: string; venue?: string; status?: string; from?: string; to?: string; page?: number; limit?: number }>({
      query: (params) => {
        const q = new URLSearchParams();
        if (params.name) q.append('name', params.name);
        if (params.venue) q.append('venue', params.venue);
        if (params.status) q.append('status', params.status);
        // Backend expects a bare "YYYY-MM-DD" date (matches how event_date
        // is stored and how AddOperationScreen submits it) — callers pass an
        // already-formatted string rather than this hook reformatting a Date.
        if (params.from) q.append('from', params.from);
        if (params.to) q.append('to', params.to);
        if (params.page) q.append('page', String(params.page));
        if (params.limit) q.append('limit', String(params.limit));
        return `operations/search?${q.toString()}`;
      },
      transformResponse: (response: { data: { operations: any[]; total: number } }) => {
        const apiOperations = response.data?.operations || [];
        const operations = apiOperations.map(
          (op: any): Operation => ({
            id: op.id.toString(),
            title: op.title || op.name,
            // The edit form needs the venue pin: without these an operation that
            // has a pin looked pin-less, and its pin could not be removed.
            venue_latitude: op.venue_latitude ?? null,
            venue_longitude: op.venue_longitude ?? null,
            venue_radius_m: op.venue_radius_m ?? null,
            event_date_raw: op.event_date,
            // See mapApiOperationToOperation above for why this reads the
            // literal calendar day instead of parsing event_date as UTC.
            date: op.date || (eventDateStringToLocalDate(op.event_date)?.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) ?? ''),
            time: formatOperationTimeRange(op.start_time, op.end_time),
            start_time: op.start_time || undefined,
            end_time: op.end_time || undefined,
            end_date: op.end_date || null,
            location: op.location || op.venue,
            gideon: op.gideon_id ? (op.gideon ? `${op.gideon.firstname} ${op.gideon.lastname}` : `Gideon #${op.gideon_id}`) : 'Not Assigned',
            gideon_id: op.gideon_id || null,
            status:
              op.status === 'scheduled' ? 'Scheduled' : op.status === 'pending' ? 'Standby' :
              op.status === 'completed' ? 'Completed' :
              op.status === 'archived' ? 'Archived' :
              op.status === 'cancelled' ? 'Cancelled' : 'Active',
            status_raw: op.status,
            // C8b: was always "1 if there's a Gideon, else 0" - a placeholder, not a
  // real headcount. Now a real batch-computed count (see
  // usecase.attachPersonnelAndCheckinCounts on the backend).
  personnel: op.personnelCount || 0,
            incidents: op.incidentCount || 0,
            checkins: op.checkinCount || 0,
            event_summary: op.event_summary || null,
            created_at: op.created_at,
          })
        );
        return { operations, total: response.data?.total || 0 };
      },
      providesTags: [{ type: 'Operation', id: 'LIST' }],
    }),
    archiveOperation: builder.mutation<any, number>({
      query: (id) => ({
        url: `operations/${id}/archive`,
        method: 'PATCH',
      }),
      // Also invalidate GIDEON_LIST (getGideonOperations' tag) — previously
      // only the Admin list was invalidated, so a Gideon's own operations
      // screen wouldn't reflect an Admin archiving one of their operations
      // without a manual refresh.
      invalidatesTags: (result, error, id) => [
        { type: 'Operation', id },
        { type: 'Operation', id: 'LIST' },
        { type: 'Operation', id: 'GIDEON_LIST' },
      ],
    }),
    // C14: Cancel/Reactivate, mirroring archiveOperation's exact shape above.
    cancelOperation: builder.mutation<any, number>({
      query: (id) => ({
        url: `operations/${id}/cancel`,
        method: 'PATCH',
      }),
      invalidatesTags: (result, error, id) => [
        { type: 'Operation', id },
        { type: 'Operation', id: 'LIST' },
        { type: 'Operation', id: 'GIDEON_LIST' },
      ],
    }),
    reactivateOperation: builder.mutation<any, number>({
      query: (id) => ({
        url: `operations/${id}/reactivate`,
        method: 'PATCH',
      }),
      invalidatesTags: (result, error, id) => [
        { type: 'Operation', id },
        { type: 'Operation', id: 'LIST' },
        { type: 'Operation', id: 'GIDEON_LIST' },
      ],
    }),
    // C14a: ends a still-active operation on the spot, mirroring
    // archiveOperation's exact shape above.
    startOperationNow: builder.mutation<any, number>({
      query: (id) => ({
        url: `operations/${id}/start-now`,
        method: 'PATCH',
      }),
      invalidatesTags: (result, error, id) => [
        { type: 'Operation', id },
        { type: 'Operation', id: 'LIST' },
        { type: 'Operation', id: 'GIDEON_LIST' },
      ],
    }),
    endOperationNow: builder.mutation<any, number>({
      query: (id) => ({
        url: `operations/${id}/end-now`,
        method: 'PATCH',
      }),
      invalidatesTags: (result, error, id) => [
        { type: 'Operation', id },
        { type: 'Operation', id: 'LIST' },
        { type: 'Operation', id: 'GIDEON_LIST' },
      ],
    }),
    getOperationReports: builder.query<OperationReport[], { operationId: number; unit?: string; type?: string; sort?: 'asc' | 'desc' }>({
      query: ({ operationId, unit, type, sort }) => {
        const q = new URLSearchParams();
        if (unit) q.append('unit', unit);
        if (type) q.append('type', type);
        if (sort) q.append('sort', sort);
        const qs = q.toString();
        return `gideon/operations/${operationId}/incidents${qs ? `?${qs}` : ''}`;
      },
      transformResponse: (response: { data: OperationReport[] }) => response.data || [],
      providesTags: (result, error, { operationId }) => [{ type: 'Incident', id: `OP-${operationId}` }],
    }),
    // C13b/C13c: same real data as getOperationReports above, but reached
    // through the Admin-or-Monitoring tier (operations/{id}/incidents)
    // instead of the Gideon-or-Admin-only /gideon/operations/{id}/incidents
    // - this is what lets M&E's own AdminReportsScreen usage see incidents at
    // all, without touching the Gideon-scoped endpoint Gideon's own screens
    // already rely on.
    getOperationIncidentsOversight: builder.query<OperationReport[], { operationId: number }>({
      query: ({ operationId }) => `operations/${operationId}/incidents`,
      transformResponse: (response: { data: OperationReport[] }) => response.data || [],
      providesTags: (result, error, { operationId }) => [{ type: 'Incident', id: `OP-${operationId}` }],
    }),
    // B13b: single-incident lookup by id, used only for deep-linking a
    // notification tap straight to the exact report - the caller only knows
    // the incident id, not which operation it's on, so this has to come
    // before the operation can even be selected in AdminReportsScreen.
    getIncidentById: builder.query<OperationReport, { incidentId: number }>({
      query: ({ incidentId }) => `incident/details/${incidentId}`,
      transformResponse: (response: { data: OperationReport }) => response.data,
      providesTags: (result, error, { incidentId }) => [{ type: 'Incident', id: incidentId }],
    }),
    createOperation: builder.mutation<any, NewOperationPayload>({
      query: (newOperation) => ({
        url: 'operations',
        method: 'POST',
        body: newOperation,
      }),
      invalidatesTags: [{ type: 'Operation', id: 'LIST' }, { type: 'Operation', id: 'GIDEON_LIST' }],
    }),

    updateOperation: builder.mutation<any, { id: number; data: UpdateOperationPayload }>({
      query: ({ id, data }) => ({
        url: `operations/${id}`,
        method: 'PUT',
        body: data,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Operation', id },
        { type: 'Operation', id: 'LIST' },
        { type: 'Operation', id: 'GIDEON_LIST' },
      ],
    }),

    deleteOperation: builder.mutation<void, number>({
      query: (id) => ({
        url: `operations/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'Operation', id: 'LIST' }, { type: 'Operation', id: 'GIDEON_LIST' }],
    }),

    // Permanent delete of an operation and everything recorded under it (Admin only).
    getOperationPurgePreview: builder.query<PurgeSummary, number>({
      query: (id) => `operations/${id}/purge-preview`,
      transformResponse: (response: { data: PurgeSummary }) => response.data,
    }),
    purgeOperation: builder.mutation<PurgeSummary, { id: number; confirmName: string }>({
      query: ({ id, confirmName }) => ({
        url: `operations/${id}/purge?confirm_name=${encodeURIComponent(confirmName)}`,
        method: 'DELETE',
      }),
      transformResponse: (response: { data: PurgeSummary }) => response.data,
      invalidatesTags: [{ type: 'Operation', id: 'LIST' }, { type: 'Operation', id: 'GIDEON_LIST' }],
    }),

    addEventSummary: builder.mutation<any, { operationId: number; summary: Record<string, any> }>({
      query: ({ operationId, summary }) => ({
        url: `gideon/operations/${operationId}`,
        method: 'PATCH',
        body: { event_summary: summary },
      }),
      invalidatesTags: (result, error, { operationId }) => [{ type: 'Operation', id: operationId }],
    }),

    attachGideonToOperation: builder.mutation<any, { user_id: number; operation_id: number }>({

        query: (body) => ({
            url: 'operations',
            method: 'PATCH',
            body,
        }),
        // Also invalidate GIDEON_LIST — assigning a Gideon to an operation
        // should make it show up in that Gideon's own operations list
        // without a manual refresh.
        invalidatesTags: [{ type: 'Operation', id: 'LIST' }, { type: 'Operation', id: 'GIDEON_LIST' }],
    }),

    getZones: builder.query<Zone[], void>({
      query: () => 'operations/zone',
      transformResponse: (response: { data: Zone[] }) => response.data || [],
      // Object-form per-row + {type,id:'LIST'} tags, matching update/delete
      // below — the previous bare 'Zone' tag matched only createZone's own
      // bare invalidation, so the list went stale after an edit or delete.
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Zone' as const, id })), { type: 'Zone', id: 'LIST' }]
          : [{ type: 'Zone', id: 'LIST' }],
    }),


    updateZone: builder.mutation<Zone, { id: number; data: Partial<NewZonePayload> }>({
      query: ({ id, data }) => ({
        url: `operations/zone/${id}`,
        method: 'PATCH',
        body: data,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Zone', id }, { type: 'Zone', id: 'LIST' }],
    }),

    deleteZone: builder.mutation<void, number>({
      query: (id) => ({
        url: `operations/zone/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'Zone', id: 'LIST' }],
    }),

    createZone: builder.mutation<any, NewZonePayload>({
      query: (newZone) => ({
        url: 'operations/zone/create',
        method: 'POST',
        body: newZone,
      }),
      invalidatesTags: [{ type: 'Zone', id: 'LIST' }],
    }),
    getRoles: builder.query<Role[], void>({
      query: () => 'admin/roles',
      transformResponse: (response: { data: Role[] }) => response.data || [],
      providesTags: ['Role'],
    }),
    updateUserRoles: builder.mutation<void, { userId: number; roles: number[] }>({
      query: ({ userId, roles }) => ({
        url: `admin/users/${userId}/roles`,
        method: 'PATCH',
        body: { roles },
      }),
      invalidatesTags: [{ type: 'Users', id: 'LIST' }],
    }),

    // --- WORKFORCE, DEPARTMENTS, REGIONS ---
    getWorkforce: builder.query<Workforce[], void>({
      query: () => 'workforce',
      transformResponse: (response: { data: Workforce[] }) => response.data || [],
      // Object-form {type,id:'LIST'} + per-row tags, matching what
      // updateWorkforce/deleteWorkforce already invalidate below — the
      // previous bare 'Workforce' string tag is a distinct cache key from
      // {type:'Workforce', id:'LIST'} and never matched those invalidations,
      // so an edit or removal never refreshed this list.
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Workforce' as const, id })), { type: 'Workforce', id: 'LIST' }]
          : [{ type: 'Workforce', id: 'LIST' }],
    }),
    searchWorkforce: builder.query<{ workforce: Workforce[]; total: number }, { page?: number; limit?: number; search?: string } | void>({
      query: (params) => {
        const p = params || {};
        const qs = new URLSearchParams();
        if (p.page) qs.set('page', String(p.page));
        if (p.limit) qs.set('limit', String(p.limit));
        if (p.search) qs.set('search', p.search);
        const query = qs.toString();
        return `workforce/search${query ? `?${query}` : ''}`;
      },
      transformResponse: (response: { data: { workforce: Workforce[]; total: number } }) => ({
        workforce: response.data?.workforce || [],
        total: response.data?.total || 0,
      }),
      providesTags: (result) =>
        result
          ? [...result.workforce.map(({ id }) => ({ type: 'Workforce' as const, id })), { type: 'Workforce', id: 'LIST' }]
          : [{ type: 'Workforce', id: 'LIST' }],
    }),
    createWorkforce: builder.mutation<Workforce, NewWorkforcePayload>({
      query: (newWorkforce) => ({
        url: 'workforce',
        method: 'POST',
        body: newWorkforce,
      }),
      transformResponse: (response: { data: Workforce }) => response.data,
      invalidatesTags: [{ type: 'Workforce', id: 'LIST' }, 'WorkforceIdSlot', 'Organization', 'Region', 'Department'],
    }),
    updateWorkforce: builder.mutation<Workforce, UpdateWorkforcePayload>({
      query: ({ id, ...body }) => ({
        url: `workforce/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Workforce', id }, { type: 'Workforce', id: 'LIST' }, 'WorkforceIdSlot'],
    }),
    deleteWorkforce: builder.mutation<{ success: boolean; id: number }, number>({
      query: (id) => ({
        url: `workforce/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Workforce', id }, { type: 'Workforce', id: 'LIST' }, 'WorkforceIdSlot', 'Organization', 'Region', 'Department'],
    }),
    getDepartments: builder.query<Department[], void>({
      query: () => 'workforce/department',
      transformResponse: (response: { data: Department[] }) => response.data || [],
      // Object-form {type,id:'LIST'} + per-row tags, matching what
      // updateDepartment already invalidates below — the previous bare
      // 'Department' string tag never matched updateDepartment's
      // {type:'Department', id:'LIST'} invalidation, so an edit never
      // refreshed this list.
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Department' as const, id })), { type: 'Department', id: 'LIST' }]
          : [{ type: 'Department', id: 'LIST' }],
    }),
    searchDepartments: builder.query<{ departments: Department[]; total: number }, { page?: number; limit?: number; search?: string } | void>({
      query: (params) => {
        const p = params || {};
        const qs = new URLSearchParams();
        if (p.page) qs.set('page', String(p.page));
        if (p.limit) qs.set('limit', String(p.limit));
        if (p.search) qs.set('search', p.search);
        const query = qs.toString();
        return `workforce/department/search${query ? `?${query}` : ''}`;
      },
      transformResponse: (response: { data: { departments: Department[]; total: number } }) => ({
        departments: response.data?.departments || [],
        total: response.data?.total || 0,
      }),
      providesTags: (result) =>
        result
          ? [...result.departments.map(({ id }) => ({ type: 'Department' as const, id })), { type: 'Department', id: 'LIST' }]
          : [{ type: 'Department', id: 'LIST' }],
    }),
    createDepartment: builder.mutation<Department, NewDepartmentPayload>({
      query: (newDepartment) => ({
        url: 'workforce/department',
        method: 'POST',
        body: newDepartment,
      }),
      transformResponse: (response: { data: Department }) => response.data,
      invalidatesTags: [{ type: 'Department', id: 'LIST' }],
    }),
    updateDepartment: builder.mutation<Department, UpdateDepartmentPayload>({
      query: ({ id, ...body }) => ({
        url: `workforce/department/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Department', id }, { type: 'Department', id: 'LIST' }],
    }),
    deleteDepartment: builder.mutation<{ success: boolean; id: number }, number>({
      query: (id) => ({
        url: `workforce/department/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Department', id }, { type: 'Department', id: 'LIST' }],
    }),
    getRegions: builder.query<Location[], void>({
      query: () => 'workforce/location',
      transformResponse: (response: { data: Location[] }) => response.data || [],
      providesTags: ['Region'],
    }),
    createRegion: builder.mutation<Location, NewLocationPayload>({
      query: (newLocation) => ({
        url: 'workforce/location',
        method: 'POST',
        body: newLocation,
      }),
      transformResponse: (response: { data: Location }) => response.data,
      invalidatesTags: ['Region'],
    }),
    updateRegion: builder.mutation<Location, { id: number; name?: string; expression?: string }>({
      query: ({ id, ...body }) => ({
        url: `workforce/location/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Region', id }, { type: 'Region', id: 'LIST' }, 'Region'],
    }),
    deleteRegion: builder.mutation<{ success: boolean; id: number }, number>({
      query: (id) => ({
        url: `workforce/location/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Region', id }, { type: 'Region', id: 'LIST' }, 'Region'],
    }),
    getOrganizations: builder.query<Organization[], void>({
      query: () => 'workforce/organization',
      transformResponse: (response: { data: Organization[] }) => response.data || [],
      providesTags: ['Organization'],
    }),
    searchOrganizations: builder.query<{ organizations: Organization[]; total: number }, { page?: number; limit?: number; search?: string } | void>({
      query: (params) => {
        const p = params || {};
        const qs = new URLSearchParams();
        if (p.page) qs.set('page', String(p.page));
        if (p.limit) qs.set('limit', String(p.limit));
        if (p.search) qs.set('search', p.search);
        const query = qs.toString();
        return `workforce/organization/search${query ? `?${query}` : ''}`;
      },
      transformResponse: (response: { data: { organizations: Organization[]; total: number } }) => ({
        organizations: response.data?.organizations || [],
        total: response.data?.total || 0,
      }),
      providesTags: ['Organization'],
    }),
    createOrganization: builder.mutation<Organization, NewOrganizationPayload>({
      query: (newOrg) => ({
        url: 'workforce/organization',
        method: 'POST',
        body: newOrg,
      }),
      transformResponse: (response: { data: Organization }) => response.data,
      invalidatesTags: ['Organization'],
    }),
    updateOrganization: builder.mutation<Organization, UpdateOrganizationPayload>({
      query: ({ id, ...body }) => ({
        url: `workforce/organization/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['Organization'],
    }),
    deleteOrganization: builder.mutation<{ success: boolean; id: number }, number>({
      query: (id) => ({
        url: `workforce/organization/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Organization'],
    }),
    getIdSlots: builder.query<WorkforceIdSlot[], number>({
      query: (organizationId) => `workforce/id-slot?organization_id=${organizationId}`,
      transformResponse: (response: { data: WorkforceIdSlot[] }) => response.data || [],
      providesTags: ['WorkforceIdSlot'],
    }),
    getIdSlotHistory: builder.query<WorkforceIdAssignment[], number>({
      query: (slotId) => `workforce/id-slot/${slotId}/history`,
      transformResponse: (response: { data: WorkforceIdAssignment[] }) => response.data || [],
    }),
    revokeWorkforceId: builder.mutation<Workforce, RevokeWorkforceIdPayload>({
      query: ({ id, reason }) => ({
        url: `workforce/${id}/revoke`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: ['Workforce', 'WorkforceIdSlot', 'Organization', 'Region', 'Department'],
    }),

    // --- NOTIFICATIONS & BROADCASTS ---
    // Real server-side notifications feed (pkg/notifications) — separate from
    // the legacy broadcast-derived `getNotifications` above, which predates
    // the notifications module and only ever showed broadcasts.
    getAppNotifications: builder.query<AppNotification[], { unread?: boolean; cleared?: boolean } | void>({
      query: (params) => {
        const qs: string[] = [];
        if (params?.unread) qs.push('unread=true');
        if (params?.cleared) qs.push('cleared=true');
        return `notifications${qs.length ? `?${qs.join('&')}` : ''}`;
      },
      transformResponse: (response: { data: AppNotification[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Notification' as const, id })), { type: 'Notification', id: 'LIST' }]
          : [{ type: 'Notification', id: 'LIST' }],
    }),
    markAppNotificationRead: builder.mutation<any, number>({
      query: (id) => ({
        url: `notifications/${id}/read`,
        method: 'PATCH',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Notification', id }, { type: 'Notification', id: 'LIST' }],
    }),
    // Each person has their own copy of every notification: these only change
    // the caller's own list. Clearing hides (never deletes) a READ notification
    // and it can be restored from the Cleared view.
    markAllAppNotificationsRead: builder.mutation<any, void>({
      query: () => ({ url: 'notifications/read-all', method: 'PATCH' }),
      invalidatesTags: [{ type: 'Notification', id: 'LIST' }],
    }),
    dismissAppNotification: builder.mutation<any, number>({
      query: (id) => ({ url: `notifications/${id}/dismiss`, method: 'PATCH' }),
      invalidatesTags: [{ type: 'Notification', id: 'LIST' }],
    }),
    restoreAppNotification: builder.mutation<any, number>({
      query: (id) => ({ url: `notifications/${id}/restore`, method: 'PATCH' }),
      invalidatesTags: [{ type: 'Notification', id: 'LIST' }],
    }),
    clearReadAppNotifications: builder.mutation<any, void>({
      query: () => ({ url: 'notifications/clear-read', method: 'PATCH' }),
      invalidatesTags: [{ type: 'Notification', id: 'LIST' }],
    }),
    // Admin only: takes a test or mistaken broadcast away from EVERYONE's list,
    // even after it was read.
    removeBroadcastForEveryone: builder.mutation<any, number>({
      query: (id) => ({ url: `broadcast/${id}/everyone`, method: 'DELETE' }),
      invalidatesTags: [{ type: 'Notification', id: 'LIST' }, 'Broadcast'],
    }),
    // Tells the server which phone (Expo push token) belongs to the signed-in
    // account, so a real push can reach it — the route already existed
    // server-side but nothing on the phone called it until now.
    registerPushToken: builder.mutation<void, { token: string; platform: 'ios' | 'android' }>({
      query: (body) => ({ url: 'notifications/push-token', method: 'POST', body }),
    }),
    createBroadcast: builder.mutation<any, NewBroadcastPayload>({
      query: (newBroadcast) => ({
        url: 'broadcast',
        method: 'POST',
        body: newBroadcast,
      }),
      invalidatesTags: ['Broadcast'],
    }),
    getBroadcasts: builder.query<Broadcast[], void>({
      query: () => 'broadcast',
      transformResponse: (response: { data: Broadcast[] }) => response.data || [],
      providesTags: ['Broadcast'],
    }),
    // Who a broadcast reached and who has read it — Admin, or the person who sent it.
    getBroadcastReceipts: builder.query<BroadcastReceipt[], number>({
      query: (id) => `broadcast/${id}/receipts`,
      transformResponse: (response: { data: BroadcastReceipt[] }) => response.data || [],
      providesTags: (result, error, id) => [{ type: 'Broadcast', id }],
    }),
    // Pulls back a broadcast nobody has read yet.
    recallBroadcast: builder.mutation<void, number>({
      query: (id) => ({ url: `broadcast/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Broadcast'],
    }),

    // (Lockdown was removed from APK 1 - no status or toggle calls.)

    // --- USER LOCATION & INFO ---
    getUsersLocations: builder.query<User[], void>({
      query: () => 'admin/users/locations',
      transformResponse: (response: { data: any[] }) => {
        const apiUsers = response.data || [];
        return apiUsers.map((apiUser: any): User => {
          const fullName = apiUser.firstname && apiUser.lastname
            ? `${apiUser.firstname} ${apiUser.lastname}`
            : apiUser.name || apiUser.user_name || 'Unknown';

          const primaryRole = (apiUser.roles && apiUser.roles.length > 0)
            ? apiUser.roles[0].role?.name?.toLowerCase().replace(/\s+/g, '_')
            : null;

          return {
            id: apiUser.id.toString(),
            name: fullName,
            firstname: apiUser.firstname,
            lastname: apiUser.lastname,
            role: primaryRole as UserRole,
            roles: (apiUser.roles || []).map((r: any) => r.role?.name?.toLowerCase().replace(/\s+/g, '_')).filter(Boolean) as UserRole[],
            avatar: apiUser.photo || FALLBACK_AVATAR_URL,
            details: apiUser.user_name,
            last_login: apiUser.last_login,
            current_location: apiUser.current_location ? {
              longitude: apiUser.current_location.longitude,
              latitude: apiUser.current_location.latitude,
              address: apiUser.current_location.address,
              created_at: apiUser.current_location.created_at,
              updated_at: apiUser.current_location.updated_at,
            } : undefined,
          };
        });
      },
      // Matches the {type,id:'LIST'} tag Users create/update/delete
      // mutations invalidate — bare 'Users' only matched updateUserLocation's
      // own bare invalidation, so this tracking list never reflected a
      // newly created/removed user.
      providesTags: [{ type: 'Users', id: 'LIST' }],
    }),
    // Backs the Tracking screen's per-person "History" view — a real,
    // already-existing backend endpoint (GetUserLocationHistory) that no
    // screen previously called; the frontend button was a stub Alert
    // instead of being wired to it.
    getUserLocationHistory: builder.query<LocationHistoryEntry[], { userId: number; limit?: number }>({
      query: ({ userId, limit }) => `admin/users/${userId}/location-history${limit ? `?limit=${limit}` : ''}`,
      transformResponse: (response: { data: LocationHistoryEntry[] }) => response.data || [],
      providesTags: (result, error, { userId }) => [{ type: 'Users', id: `LOCATION_HISTORY_${userId}` }],
    }),
    updateUserLocation: builder.mutation<any, { address: string; latitude: number; longitude: number }>({
      query: (location) => ({
        url: 'user/location',
        method: 'POST',
        body: location,
      }),
      invalidatesTags: [{ type: 'Users', id: 'LIST' }, 'User'],
    }),
    getUserInfo: builder.query<User, void>({
      query: () => 'user',
      transformResponse: (response: { data: User }) => response.data,
      providesTags: ['User'],
    }),

    // --- TRAINING MATERIALS ---
    createTraining: builder.mutation<{ success: boolean; data: TrainingMaterial }, CreateTrainingMaterialRequest>({
      query: (body) => ({
        url: 'admin/training',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Trainings'], // Refetch training lists after creation
    }),

    getAdminTrainings: builder.query<TrainingMaterial[], void>({
      query: () => 'admin/training',
      providesTags: ['Trainings'], // Cache and identify this data with the 'Trainings' tag
      transformResponse: (response: { success: boolean; data: TrainingMaterial[] }) => response.data,
    }),

    getUnitTrainings: builder.query<TrainingMaterial[], void>({
      query: () => 'training',
      providesTags: ['Trainings'], // Cache and identify this data with the 'Trainings' tag
      transformResponse: (response: { success: boolean; data: TrainingMaterial[] }) => response.data,
    }),

    getAuditLogs: builder.query<AuditLog[], number>({
      query: (userId) => `admin/audit-logs/${userId}`,
      providesTags: (result, error, userId) => [{ type: 'AuditLogs', id: userId }],
      transformResponse: (response: { success: boolean; data: AuditLog[] }) => response.data,
    }),

    // System-wide activity feed — AdminGetAuditLogsForUser above only
    // supports looking up one user's history at a time.
    getAllAuditLogs: builder.query<{ audits: AuditLog[]; total: number; failed_total: number }, { page?: number; limit?: number; action?: string } | void>({
      query: (params) => {
        const p = params || {};
        const qs = new URLSearchParams();
        if (p.page) qs.set('page', String(p.page));
        if (p.limit) qs.set('limit', String(p.limit));
        if (p.action) qs.set('action', p.action);
        const query = qs.toString();
        return `admin/audit-logs${query ? `?${query}` : ''}`;
      },
      providesTags: [{ type: 'AuditLogs', id: 'ALL' }],
      // A17c: failed_total is a real, system-wide count of failures (added
      // server-side alongside the existing total), not just the current page.
      transformResponse: (response: { success: boolean; data: { audits: AuditLog[]; total: number; failed_total: number } }) => response.data,
    }),

    // --- Traffic Control Endpoints (Updated) ---

    checkPlate: builder.query<PlateCheckResponse, string>({ 
      query: (plateNumber) => `traffic_control/plate/${plateNumber}`,
      transformResponse: (response: { data: PlateCheckResponse }) => response.data,
    }),

    getParkingZones: builder.query<ParkingZone[], void>({
      query: () => 'traffic_control/parking_zones', // Corrected endpoint
      transformResponse: (response: { data: ParkingZone[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'ParkingZone' as const, id })), { type: 'ParkingZone', id: 'LIST' }]
          : [{ type: 'ParkingZone', id: 'LIST' }],
    }),

    assignParkingZone: builder.mutation<ParkingAssignment, AssignParkingZonePayload>({
      query: (body) => ({
        url: 'traffic_control/assignments',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'ParkingAssignment', id: 'LIST' }, 'ParkingZone'],
    }),


    // --- NEW Traffic Control Endpoints ---
    
    getVehicles: builder.query<Vehicle[], void>({
        query: () => 'traffic_control/vehicles',
        transformResponse: (response: { data: Vehicle[] }) => response.data || [],
        providesTags: (result) =>
            result
            ? [...result.map(({ id }) => ({ type: 'Vehicle' as const, id })), { type: 'Vehicle', id: 'LIST' }]
            : [{ type: 'Vehicle', id: 'LIST' }],
    }),



    updateParkingZoneCapacity: builder.mutation<ParkingZone, { zoneId: number; payload: UpdateParkingZoneCapacityPayload }>({
        query: ({ zoneId, payload }) => ({
            url: `traffic_control/parking_zones/${zoneId}/capacity`,
            method: 'PATCH',
            body: payload,
        }),
        invalidatesTags: (result, error, { zoneId }) => [{ type: 'ParkingZone', id: zoneId }],
    }),

    setParkingZoneOpen: builder.mutation<ParkingZone, { zoneId: number; payload: SetParkingZoneOpenPayload }>({
        query: ({ zoneId, payload }) => ({
            url: `traffic_control/parking_zones/${zoneId}/open`,
            method: 'PATCH',
            body: payload,
        }),
        invalidatesTags: (result, error, { zoneId }) => [{ type: 'ParkingZone', id: zoneId }],
    }),

    // The officers on a zone say how many cars are parked there now (auto-marks it full at capacity).
    updateParkingZoneCount: builder.mutation<ParkingZone, { zoneId: number; count: number; note?: string }>({
      query: ({ zoneId, count, note }) => ({ url: `traffic_control/parking_zones/${zoneId}/count`, method: 'POST', body: { count, note } }),
      transformResponse: (response: { data: ParkingZone }) => response.data,
      invalidatesTags: (result, error, { zoneId }) => [{ type: 'ParkingZone', id: 'LIST' }, { type: 'ParkingZone', id: `HISTORY_${zoneId}` }],
    }),
    // Marks a zone full; route_to optionally names the zones to send cars to (empty = every zone with room).
    markParkingZoneFull: builder.mutation<ParkingZone, { zoneId: number; note?: string; route_to?: number[] }>({
      query: ({ zoneId, note, route_to }) => ({ url: `traffic_control/parking_zones/${zoneId}/full`, method: 'POST', body: { note, route_to } }),
      transformResponse: (response: { data: ParkingZone }) => response.data,
      invalidatesTags: (result, error, { zoneId }) => [{ type: 'ParkingZone', id: 'LIST' }, { type: 'ParkingZone', id: `HISTORY_${zoneId}` }],
    }),
    reopenParkingZone: builder.mutation<ParkingZone, { zoneId: number; note?: string; count?: number }>({
      query: ({ zoneId, note, count }) => ({ url: `traffic_control/parking_zones/${zoneId}/reopen`, method: 'POST', body: { note, count } }),
      transformResponse: (response: { data: ParkingZone }) => response.data,
      invalidatesTags: (result, error, { zoneId }) => [{ type: 'ParkingZone', id: 'LIST' }, { type: 'ParkingZone', id: `HISTORY_${zoneId}` }],
    }),
    getParkingZoneHistory: builder.query<ZoneLog[], number>({
      query: (zoneId) => `traffic_control/parking_zones/${zoneId}/history`,
      transformResponse: (response: { data: ZoneLog[] }) => response.data || [],
      providesTags: (result, error, zoneId) => [{ type: 'ParkingZone', id: `HISTORY_${zoneId}` }],
    }),

    createParkingZone: builder.mutation<ParkingZone, CreateParkingZonePayload>({
      query: (body) => ({
        url: 'traffic_control/parking_zones',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'ParkingZone', id: 'LIST' }],
    }),

    // Zone officer roster - who the Traffic Team Lead has assigned to which
    // zone. Standing assignment, not tied to shift check-in.
    getZoneOfficers: builder.query<ZoneOfficerAssignment[], number>({
      query: (zoneId) => `traffic_control/parking_zones/${zoneId}/officers`,
      transformResponse: (response: { data: ZoneOfficerAssignment[] }) => response.data || [],
      providesTags: (result, error, zoneId) => [{ type: 'ParkingZone', id: `OFFICERS_${zoneId}` }],
    }),

    getMyZoneAssignment: builder.query<ZoneOfficerAssignment | null, void>({
      query: () => 'traffic_control/officers/my-zone',
      transformResponse: (response: { data: ZoneOfficerAssignment | null }) => response.data ?? null,
      providesTags: [{ type: 'ParkingZone', id: 'MY_ZONE' }],
    }),

    getEligibleZoneOfficers: builder.query<Partial<User>[], void>({
      query: () => 'traffic_control/officers/eligible',
      transformResponse: (response: { data: Partial<User>[] }) => response.data || [],
    }),

    assignZoneOfficer: builder.mutation<ZoneOfficerAssignment, { zoneId: number; officerId: number }>({
      query: ({ zoneId, officerId }) => ({
        url: `traffic_control/parking_zones/${zoneId}/officers`,
        method: 'POST',
        body: { officer_id: officerId },
      }),
      invalidatesTags: (result, error, { zoneId }) => [
        { type: 'ParkingZone', id: `OFFICERS_${zoneId}` },
        { type: 'ParkingZone', id: 'MY_ZONE' },
      ],
    }),

    removeZoneOfficer: builder.mutation<void, { zoneId: number; officerId: number }>({
      query: ({ zoneId, officerId }) => ({
        url: `traffic_control/parking_zones/${zoneId}/officers/${officerId}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, { zoneId }) => [
        { type: 'ParkingZone', id: `OFFICERS_${zoneId}` },
        { type: 'ParkingZone', id: 'MY_ZONE' },
      ],
    }),

    // Vehicle parking log (pkg/parking) - a Traffic officer logging a
    // specific plate's arrival, then marking it parked/exited. Distinct
    // from the ParkingZone endpoints above (the lot itself).
    getCurrentlyParkedTraffic: builder.query<ParkingRecord[], void>({
      query: () => 'parking/current?zone=TRAFFIC',
      transformResponse: (response: { data: { data: ParkingRecord[] } }) => response.data?.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'ParkingRecord' as const, id })), { type: 'ParkingRecord', id: 'LIST' }]
          : [{ type: 'ParkingRecord', id: 'LIST' }],
    }),

    recordTrafficParking: builder.mutation<ParkingRecord, RecordTrafficParkingPayload>({
      query: (body) => ({
        url: 'parking/traffic',
        method: 'POST',
        body: { main_zone: 'TRAFFIC', ...body },
      }),
      invalidatesTags: [{ type: 'ParkingRecord', id: 'LIST' }],
    }),

    updateParkingStatus: builder.mutation<ParkingRecord, UpdateParkingStatusPayload>({
      query: ({ id, ...body }) => ({
        url: `parking/${id}/status`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: [{ type: 'ParkingRecord', id: 'LIST' }],
    }),

    // --- Incident Reporting Endpoints (Updated) ---
    reportIncident: builder.mutation<Incident, { payload: CreateIncidentPayload; userId?: number }>({
      query: ({ payload, userId }) => ({
        url: `incident${userId ? `?assigned_to=${userId}` : ''}`, // Correct endpoint
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: [{ type: 'Incident', id: 'LIST' }, { type: 'Incident', id: 'RISK_PATTERNS' }],
    }),

    getIncidents: builder.query<Incident[], void>({
      query: () => 'incident', // Corrected endpoint
      transformResponse: (response: { data: Incident[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Incident' as const, id })), { type: 'Incident', id: 'LIST' }]
          : [{ type: 'Incident', id: 'LIST' }],
    }),
    // "What am I leading right now" — every operation+role group the
    // caller currently leads (see the roster Team Lead feature), with that
    // group's members and every incident any of them filed. Open to any
    // authenticated user; only ever returns their own leaderships, so an
    // empty array is the normal result for most people.
    getMyLeadershipDashboard: builder.query<LeadershipGroup[], void>({
      query: () => 'incident/my-leadership',
      transformResponse: (response: { data: LeadershipGroup[] }) => response.data || [],
      providesTags: ['SpecialRole', { type: 'Incident', id: 'LIST' }],
    }),

    // Every operation+role group the caller is rostered on (lead or plain
    // member) with its members, so a member can see their teammates. No
    // incidents - those stay on the lead-only dashboard above.
    // M&E only: the M&E team and every team on every running operation (names, read-only).
    getOversightTeams: builder.query<OversightTeams, void>({
      query: () => 'incident/oversight-teams',
      transformResponse: (response: { data: OversightTeams }) => ({
        monitoring_team: response.data?.monitoring_team || [],
        operation_groups: response.data?.operation_groups || [],
      }),
      providesTags: ['SpecialRole'],
    }),
    getMyTeammates: builder.query<LeadershipGroup[], void>({
      query: () => 'incident/my-teammates',
      transformResponse: (response: { data: LeadershipGroup[] }) => response.data || [],
      providesTags: ['SpecialRole'],
    }),

    // Admin-wide incident export — deliberately NOT the same as getIncidents
    // above, which is scoped to "assigned to me or unassigned" (correct for
    // a personal incident feed, wrong for an org-wide export). Backend route
    // is Admin/Gideon/Monitoring-only.
    getAllIncidentsForExport: builder.query<Incident[], { status?: string; severity?: string; from?: string; to?: string } | void>({
      query: (params) => {
        const p = params || {};
        const qs = new URLSearchParams();
        if (p.status) qs.set('status', p.status);
        if (p.severity) qs.set('severity', p.severity);
        if (p.from) qs.set('from', p.from);
        if (p.to) qs.set('to', p.to);
        const query = qs.toString();
        return `incident/export${query ? `?${query}` : ''}`;
      },
      transformResponse: (response: { data: Incident[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Incident' as const, id })), { type: 'Incident', id: 'LIST' }]
          : [{ type: 'Incident', id: 'LIST' }],
    }),

    // Recurring risk patterns — rising zones and repeat person/vehicle
    // subjects computed from real incident history (Admin/Gideon/M&E only).
    // Scoped to its own RISK_PATTERNS tag rather than the bare 'Incident'
    // type: the underlying computation only depends on an incident's
    // created_at/region/suspect/vehicle fields, so status/note/QRF-flow
    // mutations (which don't touch those fields) shouldn't force a refetch
    // of this expensive aggregate query.
    getRecurringRiskPatterns: builder.query<RecurringRiskReport, void>({
      query: () => 'incident/risk-patterns',
      transformResponse: (response: { data: RecurringRiskReport }) =>
        response.data || { rising_zones: [], repeat_subjects: [] },
      providesTags: [{ type: 'Incident', id: 'RISK_PATTERNS' }],
    }),

    // Reports a specific user personally submitted (filtered by creator_id
    // server-side) — distinct from getIncidents, which returns everything
    // assigned to the caller's role.
    getIncidentsByUser: builder.query<Incident[], number>({
      query: (userId) => `incident/${userId}`,
      transformResponse: (response: { data: Incident[] }) => response.data || [],
      providesTags: (result, error, userId) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Incident' as const, id })), { type: 'Incident', id: `USER_${userId}` }]
          : [{ type: 'Incident', id: `USER_${userId}` }],
    }),
    
    getAssignedIncidents: builder.query<Incident[], number | string>({ // Accept string or number
        query: (userId) => `incident?assigned_to=${userId}`,
        transformResponse: (response: { data: Incident[] }) => response.data || [],
        providesTags: (result, error, userId) => [{ type: 'Incident', id: `ASSIGNED_${userId}` }],
    }),

    // Get incidents by unit ID (for Unit Head)
    getIncidentsByUnit: builder.query<Incident[], number | string>({
        query: (unitId) => `incident/unit/${unitId}`,
        transformResponse: (response: { data: Incident[] }) => response.data || [],
        providesTags: (result, error, unitId) => [{ type: 'Incident', id: `UNIT_${unitId}` }],
    }),

    // Get incidents filed by anyone the caller currently leads (Team Lead
    // equivalent of getIncidentsByUnit above) - no id, always "my own team"
    getIncidentsByTeamLead: builder.query<Incident[], void>({
        query: () => 'incident/my-team',
        transformResponse: (response: { data: Incident[] }) => response.data || [],
        providesTags: [{ type: 'Incident', id: 'MY_TEAM' }],
    }),

    // Escalate incident to admin (for Gideon)
    escalateIncidentToAdmin: builder.mutation<Incident, number>({
        query: (incidentId) => ({
            url: `incident/${incidentId}/escalate-admin`,
            method: 'POST',
        }),
        transformResponse: (response: { data: Incident }) => response.data,
        invalidatesTags: [{ type: 'Incident', id: 'LIST' }, 'Escalation'],
    }),

    // Escalate incident to the shared QRF queue (Unit Head only)
    escalateIncidentToQRF: builder.mutation<Incident, number>({
        query: (incidentId) => ({
            url: `incident/${incidentId}/escalate-qrf`,
            method: 'POST',
        }),
        transformResponse: (response: { data: Incident }) => response.data,
        invalidatesTags: [{ type: 'Incident', id: 'LIST' }, { type: 'Incident', id: 'QRF_QUEUE' }, 'Escalation'],
    }),

    // Unclaimed incidents escalated to QRF — visible to every QRF member
    // until one of them accepts it via acceptIncident
    getQRFEscalationQueue: builder.query<Incident[], void>({
        query: () => 'qrf/incidents/queue',
        transformResponse: (response: { data: Incident[] }) => response.data || [],
        providesTags: [{ type: 'Incident', id: 'QRF_QUEUE' }],
    }),

    // --- Crowd Control Endpoints ---
    // Real severity escalation (backend actually changes severity, unlike
    // updateIncidentDetails which only writes a descriptive action_taken note).
    escalateCrowdControlSeverity: builder.mutation<Incident, { incidentId: number; severity: 'minor' | 'moderate' | 'critical' }>({
        query: ({ incidentId, severity }) => ({
            url: `crowd_control/incident/${incidentId}/escalate-severity`,
            method: 'POST',
            body: { severity },
        }),
        transformResponse: (response: { data: Incident }) => response.data,
        invalidatesTags: [{ type: 'Incident', id: 'LIST' }],
    }),

    // Crowd Control's own note endpoint — the shared one lives under
    // /qrf/incident/{id}/note and is gated to Admin/Gideon/QRF only.
    addCrowdControlNote: builder.mutation<Incident, { incidentId: number; note: string }>({
        query: ({ incidentId, note }) => ({
            url: `crowd_control/incident/${incidentId}/note`,
            method: 'POST',
            body: { note },
        }),
        transformResponse: (response: { data: Incident }) => response.data,
        invalidatesTags: [{ type: 'Incident', id: 'LIST' }],
    }),

    // Uploads a single captured photo/video (as a base64 data URI) to S3 and
    // returns its public URL, to be included in a subsequent report/incident
    // payload's media_urls.
    uploadCrowdControlMedia: builder.mutation<{ url: string }, { media: string }>({
        query: (body) => ({
            url: `crowd_control/media`,
            method: 'POST',
            body,
        }),
        transformResponse: (response: { data: { url: string } }) => response.data,
    }),

    // G3: generic version of the above for report screens outside crowd
    // control (traffic, access control, surveillance) - these used to send
    // the phone's own local, temporary file path straight through as
    // media_urls, which looked like a real link but worked nowhere outside
    // that one device and vanished the moment the app's cache was cleared.
    uploadIncidentMedia: builder.mutation<{ url: string }, { media: string }>({
        query: (body) => ({
            url: `incident/media`,
            method: 'POST',
            body,
        }),
        transformResponse: (response: { data: { url: string } }) => response.data,
    }),

    // Atomic report+notify — creates the incident and fires the selected
    // broadcast notification(s) in one request.
    // When the report is saved but the alert is not, the server says why in
    // metadata.alert_not_sent; it is passed on as alertNotSent so the screen never
    // shows "Notified" for an alert that nobody received.
    reportCrowdControlIncident: builder.mutation<Incident & { alertNotSent?: string }, CrowdControlReportPayload>({
        query: (payload) => ({
            url: `crowd_control/report`,
            method: 'POST',
            body: payload,
        }),
        transformResponse: (response: { data: Incident; metadata?: { alert_not_sent?: string } }) => ({
            ...response.data,
            alertNotSent: response.metadata?.alert_not_sent,
        }),
        invalidatesTags: [{ type: 'Incident', id: 'LIST' }],
    }),

    // Reassign incident to a role's shared queue (qrf, access_control,
    // crowd_control, surveillance, traffic) — for Gideon. Not a permanent
    // organizational Unit; Admin no longer creates those for this purpose.
    reassignIncident: builder.mutation<Incident, { incidentId: number; role: string }>({
        query: ({ incidentId, role }) => ({
            url: `incident/${incidentId}/reassign`,
            method: 'POST',
            body: { role },
        }),
        transformResponse: (response: { data: Incident }) => response.data,
        invalidatesTags: [{ type: 'Incident', id: 'LIST' }, { type: 'Incident', id: 'ROLE_QUEUE' }, 'Escalation'],
    }),

    // Unclaimed incidents reassigned to one of the 4 non-QRF field-response
    // roles — visible to every holder of that role until one of them accepts
    // it via acceptIncident. Mirrors getQRFEscalationQueue.
    getRoleEscalationQueue: builder.query<Incident[], string>({
        query: (role) => `qrf/incidents/queue/${role}`,
        transformResponse: (response: { data: Incident[] }) => response.data || [],
        providesTags: [{ type: 'Incident', id: 'ROLE_QUEUE' }],
    }),

    updateIncidentStatus: builder.mutation<void, { id: number; payload: UpdateIncidentStatusPayload }>({
      query: ({ id, payload }) => ({
        url: `incident/status/${id}`, // Corrected endpoint
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Incident', id: id }, { type: 'Incident', id: 'LIST' }],
    }),


    // --- QRF Endpoints ---
    getQRFAssignedIncidents: builder.query<Incident[], void>({
      query: () => 'qrf/incidents/assigned',
      transformResponse: (response: { data: Incident[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'QRFIncident' as const, id })), { type: 'QRFIncident', id: 'LIST' }]
          : [{ type: 'QRFIncident', id: 'LIST' }],
    }),

    getClosedTodayIncidents: builder.query<{ incident: Incident; response_duration: string }[], void>({
      query: () => 'qrf/incidents/closed-today',
      transformResponse: (response: { data: { incident: Incident; response_duration: string }[] }) => response.data || [],
      providesTags: [{ type: 'QRFIncident', id: 'CLOSED_TODAY' }],
    }),

    acceptIncident: builder.mutation<Incident, number>({
      query: (incidentId) => ({
        url: `qrf/incident/${incidentId}/accept`,
        method: 'POST',
      }),
      transformResponse: (response: { data: Incident }) => response.data,
      invalidatesTags: [{ type: 'QRFIncident', id: 'LIST' }, { type: 'Incident', id: 'LIST' }, { type: 'Incident', id: 'QRF_QUEUE' }, { type: 'Incident', id: 'ROLE_QUEUE' }],
    }),

    // G2: releasing an accepted-then-abandoned report back to its queue -
    // this capability didn't exist anywhere before, so an accepted report
    // that nobody could actually get to just sat stuck on that one person.
    releaseIncident: builder.mutation<Incident, number>({
      query: (incidentId) => ({
        url: `qrf/incident/${incidentId}/release`,
        method: 'POST',
      }),
      transformResponse: (response: { data: Incident }) => response.data,
      invalidatesTags: [{ type: 'QRFIncident', id: 'LIST' }, { type: 'Incident', id: 'LIST' }, { type: 'Incident', id: 'QRF_QUEUE' }, { type: 'Incident', id: 'ROLE_QUEUE' }],
    }),

    markEnRoute: builder.mutation<Incident, number>({
      query: (incidentId) => ({
        url: `qrf/incident/${incidentId}/enroute`,
        method: 'POST',
      }),
      transformResponse: (response: { data: Incident }) => response.data,
      invalidatesTags: [{ type: 'QRFIncident', id: 'LIST' }, { type: 'Incident', id: 'LIST' }],
    }),

    markOnScene: builder.mutation<Incident, number>({
      query: (incidentId) => ({
        url: `qrf/incident/${incidentId}/onscene`,
        method: 'POST',
      }),
      transformResponse: (response: { data: Incident }) => response.data,
      invalidatesTags: [{ type: 'QRFIncident', id: 'LIST' }, { type: 'Incident', id: 'LIST' }],
    }),

    closeIncident: builder.mutation<Incident, { id: number; payload: CloseIncidentPayload }>({
      query: ({ id, payload }) => ({
        url: `qrf/incident/${id}/close`,
        method: 'POST',
        body: payload,
      }),
      transformResponse: (response: { data: Incident }) => response.data,
      invalidatesTags: [{ type: 'QRFIncident', id: 'LIST' }, { type: 'QRFIncident', id: 'CLOSED_TODAY' }, { type: 'Incident', id: 'LIST' }],
    }),

    addIncidentNote: builder.mutation<Incident, { incidentId: number; note: string }>({
      query: ({ incidentId, note }) => ({
        url: `qrf/incident/${incidentId}/note`,
        method: 'POST',
        body: { note },
      }),
      transformResponse: (response: { data: Incident }) => response.data,
      invalidatesTags: (result, error, { incidentId }) => [{ type: 'QRFIncident', id: incidentId }],
    }),

    attachIncidentMedia: builder.mutation<Incident, { incidentId: number; mediaBase64: string; mediaType: string }>({
      query: ({ incidentId, mediaBase64, mediaType }) => ({
        url: `qrf/incident/${incidentId}/media`,
        method: 'POST',
        body: { media_base64: mediaBase64, media_type: mediaType },
      }),
      transformResponse: (response: { data: Incident }) => response.data,
      invalidatesTags: (result, error, { incidentId }) => [{ type: 'QRFIncident', id: incidentId }],
    }),

    // --- Lost and Found Endpoints (Updated) ---
    createLostFoundItem: builder.mutation<LostFoundItem, CreateLostFoundPayload>({
      query: (body) => ({
        url: 'lost_and_found',
        method: 'POST',
        body,
      }),
      // Found in passing while fixing C5: like createVipVehicle (C4), this was
      // missing the unwrap every sibling read endpoint below already has —
      // callers got the {success,data,message} envelope back as "the item".
      // Nothing currently reads the returned value's fields, so this wasn't
      // visibly broken yet, but it's the same latent bug, fixed the same way.
      transformResponse: (response: { data: LostFoundItem }) => response.data,
      invalidatesTags: [{ type: 'LostFound', id: 'LIST' }],
    }),

    // limit/page let the list screen ask for more than the server's default
    // page of 10 — it never did before, which is why the list looked capped
    // at 10 even when more items existed. `total` (from the server's
    // metadata) is what the screen uses to know whether a "Load More" is
    // worth showing.
    getLostFoundItems: builder.query<{ items: LostFoundItem[]; total: number; returned?: number; pending?: number }, { page?: number; limit?: number } | void>({
      query: (params) => {
        const qs = new URLSearchParams();
        if (params?.page) qs.set('page', String(params.page));
        if (params?.limit) qs.set('limit', String(params.limit));
        const query = qs.toString();
        return `lost_and_found${query ? `?${query}` : ''}`;
      },
      transformResponse: (response: { data: LostFoundItem[]; metadata?: { total?: number; returned?: number; pending?: number } }) => ({
        items: response.data || [],
        total: response.metadata?.total ?? (response.data || []).length,
        // True counts across ALL items (older servers do not send them).
        returned: response.metadata?.returned,
        pending: response.metadata?.pending,
      }),
      providesTags: (result) =>
        result
          ? [...result.items.map(({ id }) => ({ type: 'LostFound' as const, id })), { type: 'LostFound', id: 'LIST' }]
          : [{ type: 'LostFound', id: 'LIST' }],
    }),

    getLostFoundItemById: builder.query<LostFoundItem, number>({
      query: (id) => `lost_and_found/${id}`,
      transformResponse: (response: { data: LostFoundItem }) => response.data,
      providesTags: (result, error, id) => [{ type: 'LostFound', id }],
    }),

    claimLostFoundItem: builder.mutation<any, { id: number; name: string; phone: string }>({
      // The backend requires a claimant name and phone (both required) —
      // sending no body at all, as this used to, fails every call with a
      // raw "EOF" JSON-decode error.
      query: ({ id, name, phone }) => ({
        url: `lost_and_found/${id}/claim`,
        method: 'POST',
        body: { name, phone },
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'LostFound', id }, { type: 'LostFound', id: 'LIST' }],
    }),

    // --- NEW Shift Endpoints ---
    

    assignShift: builder.mutation<Shift, { shiftId: number; payload: AssignShiftPayload }>({
        query: ({ shiftId, payload }) => ({
            url: `shifts/${shiftId}/assign`,
            method: 'PATCH',
            body: payload,
        }),
        invalidatesTags: (result, error, { shiftId }) => [{ type: 'Shift', id: shiftId }, 'Shift'],
    }),


    batchCreateShifts: builder.mutation<Shift[], { personnel_ids: number[]; start_time: string; end_time: string; special_duty_tag?: string; operation_id?: number }>({
        query: (body) => ({
            url: 'shifts/batch',
            method: 'POST',
            body,
        }),
        invalidatesTags: [{ type: 'Shift', id: 'LIST' }, 'Shift'],
    }),



    batchDeleteShifts: builder.mutation<{ success: boolean }, number[]>({
        query: (ids) => ({
            url: 'shifts/batch',
            method: 'DELETE',
            body: { ids },
        }),
        invalidatesTags: [{ type: 'Shift', id: 'LIST' }, 'Shift'],
    }),

    batchCompleteShifts: builder.mutation<{ success: boolean }, number[]>({
        query: (ids) => ({
            url: 'shifts/batch/complete',
            method: 'PATCH',
            body: { ids },
        }),
        invalidatesTags: [{ type: 'Shift', id: 'LIST' }, 'Shift'],
    }),

    startShift: builder.mutation<Shift, number>({
        query: (id) => ({
            url: `shifts/${id}/start`,
            method: 'PATCH',
        }),
        invalidatesTags: (result, error, id) => [{ type: 'Shift', id }, { type: 'Shift', id: 'LIST' }, { type: 'Shift', id: 'ON_DUTY' }],
    }),

    endShift: builder.mutation<Shift, number>({
        query: (id) => ({
            url: `shifts/${id}/end`,
            method: 'PATCH',
        }),
        invalidatesTags: (result, error, id) => [{ type: 'Shift', id }, { type: 'Shift', id: 'LIST' }, { type: 'Shift', id: 'ON_DUTY' }],
    }),

    getOnDutyPersonnel: builder.query<Shift[], void>({
        query: () => 'shifts/on-duty',
        transformResponse: (response: { data: Shift[] }) => response.data || [],
        providesTags: [{ type: 'Shift', id: 'ON_DUTY' }],
    }),

    // --- NEW Blacklist Endpoints ---
    addToBlacklist: builder.mutation<BlacklistEntry, AddToBlacklistPayload>({
        query: (body) => ({
            url: 'blacklist',
            method: 'POST',
            body,
        }),
        invalidatesTags: [{ type: 'Blacklist', id: 'LIST' }],
    }),
    
    getShifts: builder.query<Shift[], void>({
        query: () => 'shifts',
        transformResponse: (response: { data: Shift[] }) => response.data || [],
        providesTags: (result) =>
            result
            ? [...result.map(({ id }) => ({ type: 'Shift' as const, id })), { type: 'Shift', id: 'LIST' }]
            : [{ type: 'Shift', id: 'LIST' }],
    }),

    // One operation's map: venue circle, the people the viewer may see (names,
    // roles, positions, online, check-ins) and its incidents.
    getOperationMap: builder.query<OperationMapData, number>({
        query: (operationId) => `operation-map/${operationId}`,
        transformResponse: (response: { data: OperationMapData }) => response.data,
    }),

    // Who is closest to one incident: people checked in on its operation, nearest
    // first (Admin, M&E, the operation's Gideon and its team leads only).
    getNearestResponders: builder.query<NearestResponders, number>({
        query: (incidentId) => `operation-map/incident/${incidentId}/nearest`,
        transformResponse: (response: { data: NearestResponders }) => response.data,
    }),

    // Where one person has been on an operation since check-in (minutes 0) or the
    // last N minutes. Admin, M&E, the operation's Gideon and its team leads only.
    getOperationTrail: builder.query<OperationTrail, { operationId: number; userId: number; minutes: number }>({
        query: ({ operationId, userId, minutes }) => `operation-map/${operationId}/trail/${userId}${minutes > 0 ? `?minutes=${minutes}` : ''}`,
        transformResponse: (response: { data: OperationTrail }) => response.data,
    }),

    // "Where is...?": find a person by name, limited to who the asker may see.
    findPerson: builder.query<FoundPerson[], string>({
        query: (q) => 'operation-map/find?q=' + encodeURIComponent(q),
        transformResponse: (response: { data: FoundPerson[] }) => response.data || [],
    }),

    // Routine checks: a status (ok / issue) + notes sent any time. An issue
    // alerts the operation's Gideon (the answer says whether anyone was told).
    getRoutineChecks: builder.query<RoutineCheck[], { operationId?: number; day?: string; status?: string } | void>({
        query: (args) => {
            const params = new URLSearchParams();
            if (args && args.operationId) params.set('operation_id', String(args.operationId));
            if (args && args.day) params.set('day', args.day);
            if (args && args.status) params.set('status', args.status);
            const qs = params.toString();
            return qs ? `routine-checks?${qs}` : 'routine-checks';
        },
        transformResponse: (response: { data: RoutineCheck[] }) => response.data || [],
        providesTags: [{ type: 'RoutineCheck', id: 'LIST' }],
    }),
    createRoutineCheck: builder.mutation<RoutineCheck, CreateRoutineCheckPayload>({
        query: (body) => ({ url: 'routine-checks', method: 'POST', body }),
        transformResponse: (response: { data: RoutineCheck }) => response.data,
        invalidatesTags: [{ type: 'RoutineCheck', id: 'LIST' }, { type: 'RoutineCheck', id: 'REQUESTS' }],
    }),

    // Asking for routine checks (team lead -> their team, Gideon / Admin -> anyone).
    // "options" says whether the caller may ask at all, and whom.
    // KSF Guide: the greeting + topics, one guide, a typed question, and a saved/forwarded question.
    getGuideMe: builder.query<GuideMe, void>({
        query: () => 'guide/me',
        transformResponse: (response: { data: GuideMe }) => response.data,
        providesTags: ['Guide'],
    }),
    getGuideTopic: builder.query<GuideTopic, string>({
        query: (id) => `guide/topics/${encodeURIComponent(id)}`,
        transformResponse: (response: { data: GuideTopic }) => response.data,
        providesTags: ['Guide'],
    }),
    askGuide: builder.query<GuideAskResult, string>({
        query: (q) => `guide/ask?q=${encodeURIComponent(q)}`,
        transformResponse: (response: { data: GuideAskResult }) => response.data,
        providesTags: ['Guide'],
    }),
    saveGuideQuestion: builder.mutation<{ id: number; sent_to_people: number; message?: string }, { text: string; send_to?: 'team_lead' | 'admin' }>({
        query: (body) => ({ url: 'guide/questions', method: 'POST', body }),
        transformResponse: (response: { data: { id: number; sent_to_people: number }; message?: string }) => ({ ...response.data, message: response.message }),
    }),

    // Interactive tutor: lessons that teach the real screens. GET /active has NO data field when no
    // lesson is running (treated as none). The hint text comes in the top-level "hint" field.
    getTutorLessons: builder.query<TutorLessonSummary[], void>({
        query: () => 'tutor/lessons',
        transformResponse: (response: { data?: TutorLessonSummary[] | null }) => response?.data ?? [],
        providesTags: ['Tutor'],
    }),
    getTutorLesson: builder.query<TutorLessonView, string>({
        query: (id) => `tutor/lessons/${encodeURIComponent(id)}`,
        transformResponse: (response: { data: TutorLessonView }) => response.data,
        providesTags: ['Tutor'],
    }),
    startTutorLesson: builder.mutation<TutorActiveView, string>({
        query: (id) => ({ url: `tutor/lessons/${encodeURIComponent(id)}/start`, method: 'POST' }),
        transformResponse: (response: { data: TutorActiveView }) => response.data,
        invalidatesTags: ['Tutor'],
    }),
    getTutorActive: builder.query<TutorActiveView | null, void>({
        query: () => 'tutor/active',
        transformResponse: (response: { data?: TutorActiveView | null }) => response?.data ?? null,
        providesTags: ['Tutor'],
    }),
    advanceTutor: builder.mutation<TutorActiveView, { action: TutorAdvanceAction }>({
        query: (body) => ({ url: 'tutor/active/advance', method: 'POST', body }),
        transformResponse: (response: { data: TutorActiveView; hint?: string }) => ({ ...response.data, hint: response.hint ?? response.data?.hint }),
        invalidatesTags: ['Tutor'],
    }),
    answerTutor: builder.mutation<TutorAnswerResult, { question: number; choice: number }>({
        query: (body) => ({ url: 'tutor/active/answer', method: 'POST', body }),
        transformResponse: (response: { data: TutorAnswerResult }) => response.data,
        invalidatesTags: ['Tutor'],
    }),
    stopTutor: builder.mutation<null, void>({
        query: () => ({ url: 'tutor/active/stop', method: 'POST' }),
        transformResponse: () => null,
        invalidatesTags: ['Tutor'],
    }),
    getTutorNext: builder.query<TutorNext, void>({
        query: () => 'tutor/next',
        transformResponse: (response: { data: TutorNext }) => response.data,
        providesTags: ['Tutor'],
    }),
    getTutorHistory: builder.query<TutorHistoryItem[], void>({
        query: () => 'tutor/history',
        transformResponse: (response: { data?: TutorHistoryItem[] | null }) => response?.data ?? [],
        providesTags: ['Tutor'],
    }),
    tutorFirstDayOffered: builder.mutation<null, void>({
        query: () => ({ url: 'tutor/first-day/offered', method: 'POST' }),
        transformResponse: () => null,
        invalidatesTags: ['Tutor'],
    }),
    tutorFirstDayDismiss: builder.mutation<null, void>({
        query: () => ({ url: 'tutor/first-day/dismiss', method: 'POST' }),
        transformResponse: () => null,
        invalidatesTags: ['Tutor'],
    }),

    getInsightsMetrics: builder.query<InsightsMetric[], void>({
        query: () => 'insights/metrics',
        transformResponse: (response: { data: InsightsMetric[] }) => response.data || [],
        providesTags: ['Insights'],
    }),
    getInsightsOverview: builder.query<Chart[], { period: string }>({
        query: ({ period }) => `insights/overview?period=${encodeURIComponent(period)}`,
        transformResponse: (response: { data: { charts: Chart[] } }) => response.data?.charts || [],
        providesTags: ['Insights'],
    }),
    buildInsightsChart: builder.mutation<Chart, InsightsQuery>({
        query: (body) => ({ url: 'insights/chart', method: 'POST', body }),
        transformResponse: (response: { data: Chart }) => response.data,
    }),

    // Problems (Admin only): things the server noticed by itself. See FINDINGS_CONTRACT.md.
    getFindings: builder.query<FindingsList, { status?: string; kind?: string; limit?: number } | void>({
        query: (p) => {
            const q = new URLSearchParams();
            if (p && p.status) q.set('status', p.status);
            if (p && p.kind) q.set('kind', p.kind);
            if (p && p.limit) q.set('limit', String(p.limit));
            const s = q.toString();
            return `findings${s ? `?${s}` : ''}`;
        },
        transformResponse: (response: { data: FindingsList }) => ({ findings: response.data?.findings || [], count: response.data?.count || 0 }),
        providesTags: ['Findings'],
    }),
    getFindingsSummary: builder.query<FindingsSummary, void>({
        query: () => 'findings/summary',
        transformResponse: (response: { data: FindingsSummary }) => response.data,
        providesTags: ['Findings'],
    }),
    getFinding: builder.query<Finding, number>({
        query: (id) => `findings/${id}`,
        transformResponse: (response: { data: Finding }) => response.data,
        providesTags: ['Findings'],
    }),
    acknowledgeFinding: builder.mutation<Finding, { id: number; note?: string }>({
        query: ({ id, note }) => ({ url: `findings/${id}/acknowledge`, method: 'POST', body: { note: note || '' } }),
        transformResponse: (response: { data: Finding }) => response.data,
        invalidatesTags: ['Findings'],
    }),
    resolveFinding: builder.mutation<Finding, { id: number; note?: string }>({
        query: ({ id, note }) => ({ url: `findings/${id}/resolve`, method: 'POST', body: { note: note || '' } }),
        transformResponse: (response: { data: Finding }) => response.data,
        invalidatesTags: ['Findings'],
    }),
    getFindingChecks: builder.query<CheckState[], void>({
        query: () => 'findings/checks',
        transformResponse: (response: { data: { checks: CheckState[] } }) => response.data?.checks || [],
        providesTags: ['Findings'],
    }),
    setFindingCheck: builder.mutation<CheckState, { kind: string; body: CheckSetBody }>({
        query: ({ kind, body }) => ({ url: `findings/checks/${kind}`, method: 'PUT', body }),
        transformResponse: (response: { data: CheckState }) => response.data,
        invalidatesTags: ['Findings'],
    }),
    resetFindingCheck: builder.mutation<CheckState, string>({
        query: (kind) => ({ url: `findings/checks/${kind}/reset`, method: 'POST' }),
        transformResponse: (response: { data: CheckState }) => response.data,
        invalidatesTags: ['Findings'],
    }),
    getFindingsMorning: builder.query<MorningSummary, void>({
        query: () => 'findings/morning',
        transformResponse: (response: { data: MorningSummary }) => response.data,
        providesTags: ['Findings'],
    }),
    getFindingsDigest: builder.query<DigestState, void>({
        query: () => 'findings/digest',
        transformResponse: (response: { data: DigestState }) => response.data,
        providesTags: ['Findings'],
    }),
    setFindingsDigest: builder.mutation<DigestState, { enabled?: boolean; hour?: number }>({
        query: (body) => ({ url: 'findings/digest', method: 'PUT', body }),
        transformResponse: (response: { data: DigestState }) => response.data,
        invalidatesTags: ['Findings'],
    }),
    // sends the calling Admin a test of the morning summary notification (not the day's real one)
    sendFindingsDigestTest: builder.mutation<{ sent: boolean; lines: string[] }, void>({
        query: () => ({ url: 'findings/digest/test', method: 'POST' }),
        transformResponse: (response: { data: { sent: boolean; lines: string[] } }) => response.data,
    }),
    runFindingsNow: builder.mutation<FindingsRunResult, void>({
        query: () => ({ url: 'findings/run', method: 'POST' }),
        transformResponse: (response: { data: FindingsRunResult }) => response.data,
        invalidatesTags: ['Findings'],
    }),

    getAnalyticsOverview: builder.query<AnalyticsOverview, AnalyticsParams>({
        query: (p) => {
            const q = new URLSearchParams({ period: p.period });
            if (p.operation_id) q.set('operation_id', String(p.operation_id));
            if (p.role) q.set('role', p.role);
            return `analytics/overview?${q.toString()}`;
        },
        transformResponse: (response: { data: AnalyticsOverview }) => response.data,
    }),

    // Admin: is this person's check-in phone registered, and since when (never the phone's id).
    getCheckInPhone: builder.query<CheckInPhoneStatus, number>({
        query: (userId) => `attendance/devices/${userId}`,
        transformResponse: (response: { data: CheckInPhoneStatus }) => response.data,
        providesTags: (_r, _e, userId) => [{ type: 'Attendance', id: `PHONE-${userId}` }],
    }),
    // Admin: forget a person's registered check-in phone (they got a new one). One phone per person,
    // shared by the app and the browser; the reply message says plainly what happened.
    resetCheckInPhone: builder.mutation<{ message: string }, number>({
        query: (userId) => ({ url: `attendance/devices/${userId}/reset`, method: 'POST' }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Phone reset.' }),
        invalidatesTags: (_r, _e, userId) => [{ type: 'Attendance', id: `PHONE-${userId}` }],
    }),

    // ---- Inventory (the Guardian). No money anywhere.
    getInventoryItems: builder.query<InventoryItem[], string | void>({
        query: (search) => (search ? `inventory/items?search=${encodeURIComponent(search)}` : 'inventory/items'),
        transformResponse: (response: { data: InventoryItem[] }) => response.data || [],
        providesTags: ['Inventory'],
    }),
    addInventoryStock: builder.mutation<{ message: string; move_ids: number[] }, { name: string; quantity: number; kind?: string; location?: string; price_naira?: string; supplier?: string; invoice?: string; bought_on?: string }>({
        query: (body) => ({ url: 'inventory/stock', method: 'POST', body }),
        transformResponse: (response: { data: { message: string; move_ids: number[] } }) => response.data,
        invalidatesTags: ['Inventory'],
    }),
    issueInventory: builder.mutation<InventoryResult, { item_id: number; quantity: number; holder_type: 'user' | 'operation'; holder_id: number; due_at?: string }>({
        query: (body) => ({ url: 'inventory/issue', method: 'POST', body }),
        transformResponse: (response: { data: InventoryResult }) => response.data,
        invalidatesTags: ['Inventory'],
    }),
    returnInventory: builder.mutation<InventoryResult, { item_id: number; quantity: number; holder_type: 'user' | 'operation'; holder_id: number; condition?: string; operation_id?: number; note?: string }>({
        query: (body) => ({ url: 'inventory/return', method: 'POST', body }),
        transformResponse: (response: { data: InventoryResult }) => response.data,
        invalidatesTags: ['Inventory'],
    }),
    undoInventory: builder.mutation<{ message: string }, number>({
        query: (id) => ({ url: `inventory/moves/${id}/undo`, method: 'POST' }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Undone.' }),
        invalidatesTags: ['Inventory'],
    }),
    // Fix count: the real number in the store of a counted item, with the reason (undo works for 10 minutes: move_id)
    setInventoryCount: builder.mutation<{ message: string; old: number; new: number; move_id?: number }, { id: number; count: number; reason: string }>({
        query: ({ id, count, reason }) => ({ url: `inventory/items/${id}/set-count`, method: 'POST', body: { count, reason } }),
        transformResponse: (response: { data: { message: string; old: number; new: number; move_id?: number } }) => response.data,
        invalidatesTags: ['Inventory'],
    }),
    // the recent purchases noted on Add stock (reference only)
    getInventoryPurchases: builder.query<InventoryPurchase[], number>({
        query: (id) => `inventory/items/${id}/purchases`,
        transformResponse: (response: { data: InventoryPurchase[] }) => response.data || [],
        providesTags: ['Inventory'],
    }),
    // renames one item (only the name changes: its code, count and history stay)
    renameInventoryItem: builder.mutation<{ message: string }, { id: number; name: string }>({
        query: ({ id, name }) => ({ url: `inventory/items/${id}`, method: 'PATCH', body: { name } }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Renamed.' }),
        invalidatesTags: ['Inventory'],
    }),
    // ---- the Hand-out desk: work from a person
    getInventoryPeople: builder.query<InventoryPerson[], { search?: string; holding?: boolean } | void>({
        query: (a) => {
            const q: string[] = []
            if (a && a.search) q.push(`search=${encodeURIComponent(a.search)}`)
            if (a && a.holding) q.push('holding=1')
            return `inventory/people${q.length ? `?${q.join('&')}` : ''}`
        },
        transformResponse: (response: { data: InventoryPerson[] }) => response.data || [],
        providesTags: ['Inventory'],
    }),
    getInventoryPerson: builder.query<InventoryPersonView, number>({
        query: (id) => `inventory/people/${id}`,
        transformResponse: (response: { data: InventoryPersonView }) => response.data,
        providesTags: ['Inventory'],
    }),
    getHandOutOptions: builder.query<HandOutOptions, void>({
        query: () => 'inventory/handout-options',
        transformResponse: (response: { data: HandOutOptions }) => response.data,
        providesTags: ['Inventory'],
    }),
    handOutInventory: builder.mutation<InventoryResult, { userId: number; lines: { item_id?: number; name?: string; quantity: number }[]; due_at?: string; operation_id?: number; note?: string; in_person?: boolean }>({
        query: ({ userId, ...body }) => ({ url: `inventory/people/${userId}/handout`, method: 'POST', body }),
        transformResponse: (response: { data: InventoryResult }) => response.data,
        invalidatesTags: ['Inventory'],
    }),
    returnManyInventory: builder.mutation<InventoryResult, { userId: number; lines: { item_id: number; quantity: number; operation_id?: number }[]; condition?: string; note?: string }>({
        query: ({ userId, ...body }) => ({ url: `inventory/people/${userId}/return`, method: 'POST', body }),
        transformResponse: (response: { data: InventoryResult }) => response.data,
        invalidatesTags: ['Inventory'],
    }),
    markInventoryLost: builder.mutation<InventoryResult, { item_id: number; quantity: number; holder_id: number; operation_id?: number; note?: string }>({
        query: (body) => ({ url: 'inventory/lost', method: 'POST', body: { ...body, holder_type: 'user' } }),
        transformResponse: (response: { data: InventoryResult }) => response.data,
        invalidatesTags: ['Inventory'],
    }),
    getInventoryAttention: builder.query<InventoryAttention, void>({
        query: () => 'inventory/attention',
        transformResponse: (response: { data: InventoryAttention }) => response.data,
        providesTags: ['Inventory'],
    }),
    getInventoryRequests: builder.query<InventoryRequest[], void>({
        query: () => 'inventory/requests',
        transformResponse: (response: { data: InventoryRequest[] }) => response.data || [],
        providesTags: ['Inventory'],
    }),
    decideInventoryRequest: builder.mutation<{ message: string }, { id: number; approve: boolean; hand_to_requester?: boolean }>({
        query: ({ id, approve, hand_to_requester }) => ({ url: `inventory/requests/${id}/decide`, method: 'POST', body: { approve, hand_to_requester: !!hand_to_requester } }),
        transformResponse: (response: { message?: string; data?: { message?: string } }) => ({ message: response.data?.message || response.message || 'Done.' }),
        invalidatesTags: ['Inventory'],
    }),
    getInventoryHolders: builder.query<InventoryHolder[], void>({
        query: () => 'inventory/holders',
        transformResponse: (response: { data: InventoryHolder[] }) => response.data || [],
        providesTags: ['Inventory'],
    }),
    getInventoryPatterns: builder.query<string[], void>({
        query: () => 'inventory/patterns',
        transformResponse: (response: { data: string[] }) => response.data || [],
        providesTags: ['Inventory'],
    }),
    getInventoryReadiness: builder.query<InventoryReadiness, number>({
        query: (operationId) => `inventory/readiness/${operationId}`,
        transformResponse: (response: { data: InventoryReadiness }) => response.data,
    }),
    getPendingHandovers: builder.query<{ move_id: number; text: string; at: string }[], void>({
        query: () => 'inventory/pending',
        transformResponse: (response: { data: { move_id: number; text: string; at: string }[] }) => response.data || [],
        providesTags: ['Inventory'],
    }),
    // Request equipment: any field officer on an operation asks the Guardian; the server decides who may.
    // The argument is only a cache key (who is signed in and which role they act as): the answer depends on both.
    getEquipmentRequestOptions: builder.query<EquipmentRequestOptions, string | void>({
        query: () => 'inventory/request-options',
        transformResponse: (response: { data: EquipmentRequestOptions }) => response.data || { operations: [], items: [] },
        providesTags: ['Inventory'],
    }),
    getMyEquipmentRequests: builder.query<InventoryRequest[], void>({
        query: () => 'inventory/requests?mine=1',
        transformResponse: (response: { data: InventoryRequest[] }) => response.data || [],
        providesTags: ['Inventory'],
    }),
    askForEquipment: builder.mutation<{ message: string }, { operation_id: number; lines: { name: string; quantity: number }[]; note?: string }>({
        query: (body) => ({ url: 'inventory/requests', method: 'POST', body }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Sent.' }),
        invalidatesTags: ['Inventory'],
    }),
    markEquipmentReceived: builder.mutation<{ message: string }, { id: number; note?: string }>({
        query: ({ id, note }) => ({ url: `inventory/requests/${id}/received`, method: 'POST', body: { note: note || '' } }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Thank you. The Guardian has been told.' }),
        invalidatesTags: ['Inventory'],
    }),
    confirmHandover: builder.mutation<{ message: string }, { id: number; unlock_method: 'biometric' | 'pin' }>({
        query: ({ id, unlock_method }) => ({ url: `inventory/handover/${id}/confirm`, method: 'POST', body: { unlock_method } }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Thank you. Your receipt is confirmed.' }),
        invalidatesTags: ['Inventory'],
    }),

    // ---- Secretariat (the Secretary). Nothing is deleted - records are withdrawn with a reason. No money anywhere.
    getSecBrief: builder.query<SecBrief, void>({
        query: () => 'secretariat/brief',
        // The server sends null for an empty list; the screens want [].
        transformResponse: (response: { data: SecBrief }) => {
            const d: any = response.data || {}
            const keys = ['meetings_today', 'meetings_soon', 'actions_due', 'actions_overdue', 'actions_without_owner', 'letters_awaiting_approval', 'drafts', 'replies_awaited', 'notices_with_unread', 'operations_starting', 'things_noticed']
            keys.forEach((k) => { d[k] = d[k] || [] })
            return d as SecBrief
        },
        providesTags: ['Secretariat'],
    }),
    searchSecRecords: builder.query<SecHit[], string>({
        query: (q) => `secretariat/search?q=${encodeURIComponent(q)}`,
        transformResponse: (response: { data: SecHit[] }) => response.data || [],
    }),
    getSecPeople: builder.query<SecPerson[], string>({
        query: (q) => `secretariat/people?q=${encodeURIComponent(q)}`,
        transformResponse: (response: { data: SecPerson[] }) => response.data || [],
    }),
    getSecUsers: builder.query<SecUser[], string>({
        query: (q) => `secretariat/people/all?search=${encodeURIComponent(q)}`,
        transformResponse: (response: { data: { people?: SecUser[] } }) => response.data?.people ?? [],
        providesTags: ['Secretariat'],
    }),
    getSecPersonAttendance: builder.query<SecPersonAttendance, number>({
        query: (id) => `secretariat/people/${id}/attendance`,
        transformResponse: (response: { data: SecPersonAttendance }) => response.data,
        providesTags: ['Secretariat'],
    }),
    getSecOperationChoices: builder.query<SecOpChoice[], string>({
        query: (scope) => `secretariat/operations?scope=${scope}`,
        transformResponse: (response: { data: SecOpChoice[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    getSecOperationsAttendance: builder.query<SecOpAttSummary[], string>({
        query: (scope) => `secretariat/attendance/operations?scope=${scope}`,
        transformResponse: (response: { data: SecOpAttSummary[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    getSecOperationAttendance: builder.query<SecOpAttendance, number>({
        query: (id) => `secretariat/attendance/operations/${id}`,
        transformResponse: (response: { data: SecOpAttendance }) => response.data,
        providesTags: ['Secretariat'],
    }),
    getSecRollCalls: builder.query<SecRollSummary[], string | void>({
        query: (kind) => `secretariat/roll-calls${kind ? `?kind=${kind}` : ''}`,
        transformResponse: (response: { data: SecRollSummary[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    getSecRollCall: builder.query<SecRollCallView, number>({
        query: (id) => `secretariat/roll-calls/${id}`,
        transformResponse: (response: { data: SecRollCallView }) => response.data,
        providesTags: ['Secretariat'],
    }),
    startSecRollCall: builder.mutation<SecRollCallView, SecRollIn>({
        query: (body) => ({ url: 'secretariat/roll-calls', method: 'POST', body }),
        transformResponse: (response: { data: SecRollCallView }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    markSecRoll: builder.mutation<SecRollCallView, { id: number; user_ids: number[]; status: SecAttStatus; note?: string }>({
        query: ({ id, ...body }) => ({ url: `secretariat/roll-calls/${id}/mark`, method: 'POST', body }),
        transformResponse: (response: { data: SecRollCallView }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    markSecRollGuest: builder.mutation<SecRollCallView, { id: number; name: string; status: SecAttStatus }>({
        query: ({ id, ...body }) => ({ url: `secretariat/roll-calls/${id}/mark-guest`, method: 'POST', body }),
        transformResponse: (response: { data: SecRollCallView }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    markAllSecRoll: builder.mutation<SecRollCallView, { id: number; status: SecAttStatus; only_unmarked: boolean }>({
        query: ({ id, ...body }) => ({ url: `secretariat/roll-calls/${id}/mark-all`, method: 'POST', body }),
        transformResponse: (response: { data: SecRollCallView }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    removeSecRollEntry: builder.mutation<SecRollCallView, { id: number; entry_id: number; reason: string }>({
        query: ({ id, ...body }) => ({ url: `secretariat/roll-calls/${id}/remove`, method: 'POST', body }),
        transformResponse: (response: { data: SecRollCallView }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    closeSecRoll: builder.mutation<SecRollCallView, number>({
        query: (id) => ({ url: `secretariat/roll-calls/${id}/close`, method: 'POST', body: {} }),
        transformResponse: (response: { data: SecRollCallView }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    reopenSecRoll: builder.mutation<SecRollCallView, { id: number; reason: string }>({
        query: ({ id, reason }) => ({ url: `secretariat/roll-calls/${id}/reopen`, method: 'POST', body: { reason } }),
        transformResponse: (response: { data: SecRollCallView }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    getSecMeetings: builder.query<SecMeeting[], string | void>({
        query: (scope) => `secretariat/meetings${scope ? `?scope=${scope}` : ''}`,
        transformResponse: (response: { data: SecMeeting[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    getSecMeeting: builder.query<SecMeeting, number>({
        query: (id) => `secretariat/meetings/${id}`,
        transformResponse: (response: { data: SecMeeting }) => response.data,
        providesTags: ['Secretariat'],
    }),
    createSecMeeting: builder.mutation<{ meeting: SecMeeting; clash?: SecClashResult }, SecMeetingIn>({
        query: (body) => ({ url: 'secretariat/meetings', method: 'POST', body }),
        transformResponse: (response: { data: { meeting: SecMeeting; clash?: SecClashResult } }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    editSecMeeting: builder.mutation<SecMeetingEditResult, { id: number } & SecMeetingEdit>({
        query: ({ id, ...body }) => ({ url: `secretariat/meetings/${id}`, method: 'PATCH', body }),
        transformResponse: (response: { data: SecMeetingEditResult }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    getSecMeetingBrief: builder.query<{ lines: string[]; to_prepare: string[] }, number>({
        query: (id) => `secretariat/meetings/${id}/brief`,
        transformResponse: (response: { data: { lines?: string[]; to_prepare?: string[] } }) => ({ lines: response.data?.lines ?? [], to_prepare: response.data?.to_prepare ?? [] }),
        providesTags: ['Secretariat'],
    }),
    remindSecPending: builder.mutation<{ reminded: number }, number>({
        query: (id) => ({ url: `secretariat/meetings/${id}/remind-pending`, method: 'POST', body: {} }),
        transformResponse: (response: { data: { reminded: number } }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    markSecMeetingHeld: builder.mutation<SecMeeting, { id: number; present_ids: number[] }>({
        query: ({ id, present_ids }) => ({ url: `secretariat/meetings/${id}/held`, method: 'POST', body: { present_ids } }),
        transformResponse: (response: { data: SecMeeting }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    cancelSecMeeting: builder.mutation<SecMeeting, { id: number; reason: string }>({
        query: ({ id, reason }) => ({ url: `secretariat/meetings/${id}/cancel`, method: 'POST', body: { reason } }),
        transformResponse: (response: { data: SecMeeting }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    getSecInvitations: builder.query<SecMeeting[], void>({
        query: () => 'secretariat/my/invitations',
        transformResponse: (response: { data: SecMeeting[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    replySecMeeting: builder.mutation<SecMeeting, { id: number; reply: 'coming' | 'cannot'; reason?: string }>({
        query: ({ id, ...body }) => ({ url: `secretariat/meetings/${id}/reply`, method: 'POST', body }),
        transformResponse: (response: { data: SecMeeting }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    buildSecMinutes: builder.mutation<SecMinutesResult, { meeting_id?: number; title?: string; venue?: string; lines: string; preview?: boolean }>({
        query: (body) => ({ url: 'secretariat/minutes', method: 'POST', body }),
        transformResponse: (response: { data: SecMinutesResult }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    getSecMinutes: builder.query<SecMinute[], string | void>({
        query: (search) => (search ? `secretariat/minutes?search=${encodeURIComponent(search)}` : 'secretariat/minutes'),
        transformResponse: (response: { data: SecMinute[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    getSecMinute: builder.query<SecMinuteView, number>({
        query: (id) => `secretariat/minutes/${id}`,
        transformResponse: (response: { data: SecMinuteView }) => response.data,
        providesTags: ['Secretariat'],
    }),
    withdrawSecMinute: builder.mutation<{ message: string }, { id: number; reason: string }>({
        query: ({ id, reason }) => ({ url: `secretariat/minutes/${id}/withdraw`, method: 'POST', body: { reason } }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Withdrawn.' }),
        invalidatesTags: ['Secretariat'],
    }),
    getSecActions: builder.query<SecAction[], { status?: string; overdue?: boolean; no_owner?: boolean; meeting_id?: number } | void>({
        query: (f) => {
            const p = new URLSearchParams()
            if (f?.status) p.set('status', f.status)
            if (f?.overdue) p.set('overdue', '1')
            if (f?.no_owner) p.set('no_owner', '1')
            if (f?.meeting_id) p.set('meeting_id', String(f.meeting_id))
            const qs = p.toString()
            return `secretariat/actions${qs ? `?${qs}` : ''}`
        },
        transformResponse: (response: { data: SecAction[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    setSecDependency: builder.mutation<SecAction, { id: number; blocked_by_id: number }>({
        query: ({ id, blocked_by_id }) => ({ url: `secretariat/actions/${id}/depends`, method: 'POST', body: { blocked_by_id } }),
        transformResponse: (response: { data: SecAction }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    getSecMatters: builder.query<SecMatter[], void>({
        query: () => 'secretariat/matters',
        transformResponse: (response: { data: SecMatter[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    getSecMatter: builder.query<SecMatterView, number>({
        query: (id) => `secretariat/matters/${id}`,
        transformResponse: (response: { data: SecMatterView }) => response.data,
        providesTags: ['Secretariat'],
    }),
    openSecMatter: builder.mutation<SecMatterView, { title: string; keywords?: string }>({
        query: (body) => ({ url: 'secretariat/matters', method: 'POST', body }),
        transformResponse: (response: { data: SecMatterView }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    linkSecMatter: builder.mutation<{ message: string }, { id: number; kind: 'meeting' | 'action' | 'document' | 'register'; record_id: number }>({
        query: ({ id, kind, record_id }) => ({ url: `secretariat/matters/${id}/link`, method: 'POST', body: { kind, id: record_id } }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Linked.' }),
        invalidatesTags: ['Secretariat'],
    }),
    closeSecMatter: builder.mutation<{ message: string }, { id: number; note?: string }>({
        query: ({ id, note }) => ({ url: `secretariat/matters/${id}/close`, method: 'POST', body: { note: note || '' } }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Closed.' }),
        invalidatesTags: ['Secretariat'],
    }),
    getMySecActions: builder.query<SecAction[], void>({
        query: () => 'secretariat/my/actions',
        transformResponse: (response: { data: SecAction[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    addSecAction: builder.mutation<SecAction, { text: string; owner_id?: number; owner_name?: string; due?: string; meeting_id?: number }>({
        query: (body) => ({ url: 'secretariat/actions', method: 'POST', body }),
        transformResponse: (response: { data: SecAction }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    doneSecAction: builder.mutation<SecAction, { id: number; note?: string }>({
        query: ({ id, note }) => ({ url: `secretariat/actions/${id}/done`, method: 'POST', body: { note: note || '' } }),
        transformResponse: (response: { data: SecAction }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    reassignSecAction: builder.mutation<SecAction, { id: number; owner_id: number; due?: string }>({
        query: ({ id, ...body }) => ({ url: `secretariat/actions/${id}/reassign`, method: 'POST', body }),
        transformResponse: (response: { data: SecAction }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    withdrawSecAction: builder.mutation<{ message: string }, { id: number; reason: string }>({
        query: ({ id, reason }) => ({ url: `secretariat/actions/${id}/withdraw`, method: 'POST', body: { reason } }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Withdrawn.' }),
        invalidatesTags: ['Secretariat'],
    }),
    getSecTemplates: builder.query<SecTemplate[], void>({
        query: () => 'secretariat/templates',
        transformResponse: (response: { data: SecTemplate[] }) => response.data || [],
    }),
    getSecDocuments: builder.query<SecDocument[], { status?: string; kind?: string } | void>({
        query: (f) => {
            const p = new URLSearchParams()
            if (f?.status) p.set('status', f.status)
            if (f?.kind) p.set('kind', f.kind)
            const qs = p.toString()
            return `secretariat/documents${qs ? `?${qs}` : ''}`
        },
        transformResponse: (response: { data: SecDocument[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    getSecDocument: builder.query<SecDocument, number>({
        query: (id) => `secretariat/documents/${id}`,
        transformResponse: (response: { data: SecDocument }) => response.data,
        providesTags: ['Secretariat'],
    }),
    draftSecDocument: builder.mutation<SecDocument, SecDocIn>({
        query: (body) => ({ url: 'secretariat/documents', method: 'POST', body }),
        transformResponse: (response: { data: SecDocument }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    updateSecDocument: builder.mutation<SecDocument, { id: number } & SecDocIn>({
        query: ({ id, ...body }) => ({ url: `secretariat/documents/${id}`, method: 'PATCH', body }),
        transformResponse: (response: { data: SecDocument }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    submitSecDocument: builder.mutation<{ document: SecDocument; message: string }, number>({
        query: (id) => ({ url: `secretariat/documents/${id}/submit`, method: 'POST' }),
        transformResponse: (response: { data: SecDocument; message?: string }) => ({ document: response.data, message: response.message || 'Done.' }),
        invalidatesTags: ['Secretariat'],
    }),
    approveSecDocument: builder.mutation<{ document: SecDocument; message: string }, number>({
        query: (id) => ({ url: `secretariat/documents/${id}/approve`, method: 'POST' }),
        transformResponse: (response: { data: SecDocument; message?: string }) => ({ document: response.data, message: response.message || 'Approved and sent.' }),
        invalidatesTags: ['Secretariat'],
    }),
    returnSecDocument: builder.mutation<{ message: string }, { id: number; note: string }>({
        query: ({ id, note }) => ({ url: `secretariat/documents/${id}/return`, method: 'POST', body: { note } }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Sent back.' }),
        invalidatesTags: ['Secretariat'],
    }),
    withdrawSecDocument: builder.mutation<{ message: string }, { id: number; reason: string }>({
        query: ({ id, reason }) => ({ url: `secretariat/documents/${id}/withdraw`, method: 'POST', body: { reason } }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Withdrawn.' }),
        invalidatesTags: ['Secretariat'],
    }),
    sendSecNotice: builder.mutation<SecNotice, { title: string; body: string; audience: string }>({
        query: (body) => ({ url: 'secretariat/notices', method: 'POST', body }),
        transformResponse: (response: { data: SecNotice }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    getSecNotices: builder.query<SecNotice[], void>({
        query: () => 'secretariat/notices',
        transformResponse: (response: { data: SecNotice[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    getSecNoticeReaders: builder.query<SecReaders, number>({
        query: (id) => `secretariat/notices/${id}/readers`,
        transformResponse: (response: { data: SecReaders }) => response.data,
        providesTags: ['Secretariat'],
    }),
    remindSecNotice: builder.mutation<{ message: string }, number>({
        query: (id) => ({ url: `secretariat/notices/${id}/remind`, method: 'POST' }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Reminded.' }),
        invalidatesTags: ['Secretariat'],
    }),
    getMySecNotices: builder.query<SecNotice[], void>({
        query: () => 'secretariat/my/notices',
        transformResponse: (response: { data: SecNotice[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    readSecNotice: builder.mutation<{ message: string }, number>({
        query: (id) => ({ url: `secretariat/notices/${id}/read`, method: 'POST' }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Marked as read.' }),
        invalidatesTags: ['Secretariat'],
    }),
    getSecRegister: builder.query<SecRegisterEntry[], { direction?: string; status?: string; waiting?: boolean; search?: string } | void>({
        query: (f) => {
            const p = new URLSearchParams()
            if (f?.direction) p.set('direction', f.direction)
            if (f?.status) p.set('status', f.status)
            if (f?.waiting) p.set('waiting', '1')
            if (f?.search) p.set('search', f.search)
            const qs = p.toString()
            return `secretariat/register${qs ? `?${qs}` : ''}`
        },
        transformResponse: (response: { data: SecRegisterEntry[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    logSecIncoming: builder.mutation<SecRegisterEntry, SecRegisterIn>({
        query: (body) => ({ url: 'secretariat/register', method: 'POST', body }),
        transformResponse: (response: { data: SecRegisterEntry }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    updateSecRegister: builder.mutation<SecRegisterEntry, { id: number; status?: string; with_user_id?: number; reply_due?: string; notes?: string }>({
        query: ({ id, ...body }) => ({ url: `secretariat/register/${id}`, method: 'PATCH', body }),
        transformResponse: (response: { data: SecRegisterEntry }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    setSecRegisterPhoto: builder.mutation<SecRegisterEntry, { id: number; photo: string }>({
        query: ({ id, photo }) => ({ url: `secretariat/register/${id}/photo`, method: 'POST', body: { photo } }),
        transformResponse: (response: { data: SecRegisterEntry }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    remindSecRegister: builder.mutation<{ message: string }, number>({
        query: (id) => ({ url: `secretariat/register/${id}/remind`, method: 'POST' }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Reminder sent.' }),
        invalidatesTags: ['Secretariat'],
    }),
    withdrawSecRegister: builder.mutation<{ message: string }, { id: number; reason: string }>({
        query: ({ id, reason }) => ({ url: `secretariat/register/${id}/withdraw`, method: 'POST', body: { reason } }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Withdrawn.' }),
        invalidatesTags: ['Secretariat'],
    }),
    getSecLibrary: builder.query<SecLibraryItem[], string | void>({
        query: (search) => (search ? `secretariat/library?search=${encodeURIComponent(search)}` : 'secretariat/library'),
        transformResponse: (response: { data: SecLibraryItem[] }) => response.data || [],
        providesTags: ['Secretariat'],
    }),
    addSecLibrary: builder.mutation<SecLibraryItem, { title: string; category: string; body: string }>({
        query: (body) => ({ url: 'secretariat/library', method: 'POST', body }),
        transformResponse: (response: { data: SecLibraryItem }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    reviseSecLibrary: builder.mutation<SecLibraryItem, { id: number; title: string; category: string; body: string }>({
        query: ({ id, ...body }) => ({ url: `secretariat/library/${id}/revise`, method: 'POST', body }),
        transformResponse: (response: { data: SecLibraryItem }) => response.data,
        invalidatesTags: ['Secretariat'],
    }),
    getSecOperationFile: builder.query<SecOperationFile, number>({
        query: (id) => `secretariat/operation-file/${id}`,
        transformResponse: (response: { data: SecOperationFile }) => response.data,
    }),
    getMySecLetters: builder.query<SecMyLetters, void>({
        query: () => 'secretariat/my/letters?limit=100',
        transformResponse: (response: { data: SecMyLetters }) => ({ items: response.data?.items ?? [], total: response.data?.total ?? 0, unread: response.data?.unread ?? 0 }),
        providesTags: ['Secretariat'],
    }),
    getMySecLetter: builder.query<SecMyLetterFull, number>({
        query: (id) => `secretariat/my/letters/${id}`,
        transformResponse: (response: { data: SecMyLetterFull }) => response.data,
        // opening a letter marks it read, so the list and the card refresh afterwards
        providesTags: ['Secretariat'],
    }),
    readSecLetter: builder.mutation<{ message: string }, number>({
        query: (id) => ({ url: `secretariat/my/letters/${id}/read`, method: 'POST' }),
        transformResponse: (response: { message?: string }) => ({ message: response.message || 'Marked as read.' }),
        invalidatesTags: ['Secretariat'],
    }),
    previewSecAudience: builder.mutation<SecAudienceSummary, string>({
        query: (audience) => ({ url: 'secretariat/audience/preview', method: 'POST', body: { audience } }),
        transformResponse: (response: { data: SecAudienceSummary }) => ({ count: response.data?.count ?? 0, label: response.data?.label ?? '', names: response.data?.names ?? [] }),
    }),
    getMySecSummary: builder.query<SecSummary, void>({
        query: () => 'secretariat/my/summary',
        transformResponse: (response: { data: SecSummary }) => response.data,
        providesTags: ['Secretariat'],
    }),

    sendAssistantMessage: builder.mutation<AssistantResponse, AssistantRequest>({
        query: (body) => ({ url: 'assistant/message', method: 'POST', body }),
        transformResponse: (response: { data: AssistantResponse }) => response.data,
    }),

    getRoutineCheckAskOptions: builder.query<RoutineCheckAskOption[], void>({
        query: () => 'routine-checks/requests/options',
        transformResponse: (response: { data: RoutineCheckAskOption[] }) => response.data || [],
    }),
    getRoutineCheckRequests: builder.query<RoutineCheckRequest[], void>({
        query: () => 'routine-checks/requests',
        transformResponse: (response: { data: RoutineCheckRequest[] }) => response.data || [],
        providesTags: [{ type: 'RoutineCheck', id: 'REQUESTS' }],
    }),
    createRoutineCheckRequest: builder.mutation<RoutineCheckRequest, CreateRoutineCheckRequestPayload>({
        query: (body) => ({ url: 'routine-checks/requests', method: 'POST', body }),
        transformResponse: (response: { data: RoutineCheckRequest }) => response.data,
        invalidatesTags: [{ type: 'RoutineCheck', id: 'REQUESTS' }],
    }),

    // Presence: the app says "I'm open" about once a minute; the server counts a
    // person online for 3 minutes after their last beat. Nothing is stored.
    sendHeartbeat: builder.mutation<void, void>({
        query: () => ({ url: 'presence/heartbeat', method: 'POST' }),
    }),
    getOnlineUserIds: builder.query<number[], void>({
        query: () => 'presence/online',
        transformResponse: (response: { data: number[] }) => response.data || [],
    }),
    // When each visible person was last active (user id -> unix seconds).
    getLastActive: builder.query<Record<string, number>, void>({
        query: () => 'presence/last-active',
        transformResponse: (response: { data: Record<string, number> }) => response.data || {},
    }),

    // Check-in / check-out with location (one per person per operation per day).
    getMyAttendance: builder.query<AttendanceStatus, void>({
        query: () => 'attendance/me',
        transformResponse: (response: { data: AttendanceStatus }) => response.data,
        providesTags: [{ type: 'Attendance', id: 'ME' }],
    }),
    getAttendance: builder.query<AttendanceRecord[], { operationId?: number; day?: string } | void>({
        query: (args) => {
            const params = new URLSearchParams();
            if (args && args.operationId) params.set('operation_id', String(args.operationId));
            if (args && args.day) params.set('day', args.day);
            const qs = params.toString();
            return qs ? `attendance?${qs}` : 'attendance';
        },
        transformResponse: (response: { data: AttendanceRecord[] }) => response.data || [],
        providesTags: [{ type: 'Attendance', id: 'LIST' }],
    }),
    checkIn: builder.mutation<AttendanceRecord, AttendanceCheckPayload>({
        query: (body) => ({ url: 'attendance/check-in', method: 'POST', body }),
        transformResponse: (response: { data: AttendanceRecord }) => response.data,
        invalidatesTags: [{ type: 'Attendance', id: 'ME' }, { type: 'Attendance', id: 'LIST' }],
    }),
    checkOut: builder.mutation<AttendanceRecord, AttendanceCheckPayload>({
        query: (body) => ({ url: 'attendance/check-out', method: 'POST', body }),
        transformResponse: (response: { data: AttendanceRecord }) => response.data,
        invalidatesTags: [{ type: 'Attendance', id: 'ME' }, { type: 'Attendance', id: 'LIST' }],
    }),

    getShiftsByUser: builder.query<Shift[], number>({
        query: (userId) => `shifts/user/${userId}`,
        transformResponse: (response: { data: Shift[] }) => response.data || [],
        providesTags: (result, error, userId) =>
            result
            ? [...result.map(({ id }) => ({ type: 'Shift' as const, id })), { type: 'Shift', id: `USER_${userId}` }]
            : [{ type: 'Shift', id: `USER_${userId}` }],
    }),

    getEscalations: builder.query<any[], void>({
        query: () => 'incident/escalations',
        transformResponse: (response: { data: any[] }) => response.data || [],
        providesTags: ['Escalation'],
    }),

    getBlacklist: builder.query<BlacklistEntry[], void>({
        query: () => 'blacklist',
        transformResponse: (response: { data: BlacklistEntry[] }) => response.data || [],
        providesTags: (result) =>
            result
            ? [...result.map(({ id }) => ({ type: 'Blacklist' as const, id })), { type: 'Blacklist', id: 'LIST' }]
            : [{ type: 'Blacklist', id: 'LIST' }],
    }),
    
    checkBlacklist: builder.query<BlacklistCheck, { user_id?: number, other_user_id?: number }>({
        query: (params) => ({
            url: 'blacklist/check',
            params,
        }),
        transformResponse: (response: { data: BlacklistCheck }) => response.data,
    }),

    removeFromBlacklist: builder.mutation<{ success: boolean, message: string }, number>({
        query: (id) => ({
            url: `blacklist/${id}`,
            method: 'DELETE',
        }),
        invalidatesTags: [{ type: 'Blacklist', id: 'LIST' }],
    }),

    updateBlacklist: builder.mutation<BlacklistEntry, { id: number; body: UpdateBlacklistPayload }>({
        query: ({ id, body }) => ({
            url: `blacklist/${id}`,
            method: 'PUT',
            body,
        }),
        invalidatesTags: [{ type: 'Blacklist', id: 'LIST' }],
    }),

    // C13: outsider (OtherUsers) search/create for the blacklist add/edit
    // screens' PersonLinkPicker — same Admin-or-Monitoring write gate as the
    // rest of the blacklist routes.
    searchBlacklistOtherUsers: builder.query<{ users: any[]; total: number }, { search?: string; limit?: number; page?: number }>({
        query: (params) => ({
            url: 'blacklist/other-users/search',
            params,
        }),
        transformResponse: (response: { data: { users: any[]; total: number } }) => response.data || { users: [], total: 0 },
    }),

    createBlacklistOtherUser: builder.mutation<{ id: number; name: string }, { name: string; identity: string; contact: string; tag: 'regular' | 'VIP' }>({
        query: (body) => ({
            url: 'blacklist/other-users',
            method: 'POST',
            body,
        }),
        transformResponse: (response: { data: { id: number; name: string } }) => response.data,
    }),

    // C13b: links (or, with blacklistEntryId 0, unlinks) a filed incident to
    // the real person a blacklist entry is about - operationId is only used
    // to invalidate that operation's own already-fetched report list so the
    // detail modal shows the new link without a manual refresh.
    linkIncidentToBlacklist: builder.mutation<void, { incidentId: number; blacklistEntryId: number; operationId: number }>({
        query: ({ incidentId, blacklistEntryId }) => ({
            url: `blacklist/incidents/${incidentId}/link`,
            method: 'PUT',
            body: { blacklist_entry_id: blacklistEntryId },
        }),
        invalidatesTags: (result, error, { operationId }) => [{ type: 'Incident', id: `OP-${operationId}` }],
    }),

    // Bulk blacklist import (CSV) — same shape as uploadUsersCsv/getBulkUserImportJob:
    // the upload just starts a background job, the screen polls the job
    // until it leaves "processing" and refetches the blacklist list itself
    // once it does, rather than invalidating here (the entries don't exist
    // yet at upload time).
    uploadBlacklistCsv: builder.mutation<BulkImportJob, FormData>({
        query: (formData) => ({
            url: 'blacklist/bulk',
            method: 'POST',
            body: formData,
            headers: {
                'Content-Type': 'multipart/form-data',
            },
        }),
        transformResponse: (response: { data: BulkImportJob }) => response.data,
    }),
    getBulkBlacklistImportJob: builder.query<BulkImportJob, number>({
      query: (jobId) => `blacklist/bulk/${jobId}`,
      transformResponse: (response: { data: BulkImportJob }) => response.data,
    }),

    // --- RULE ENGINE ---
    getTriggers: builder.query<any[], void>({
      query: () => 'rules/triggers',
      transformResponse: (response: { data: any[] }) => response.data || [],
      providesTags: ['Blacklist'], // Using Blacklist tags for simplicity as they are related
    }),

    createTrigger: builder.mutation<any, any>({
      query: (body) => ({
        url: 'rules/triggers',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Blacklist'],
    }),

    updateTrigger: builder.mutation<any, { id: number; body: any }>({
      query: ({ id, body }) => ({
        url: `rules/triggers/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['Blacklist'],
    }),

    deleteTrigger: builder.mutation<any, number>({
      query: (id) => ({
        url: `rules/triggers/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Blacklist'],
    }),

    getTriggerLogs: builder.query<any[], void>({
      query: () => 'rules/logs',
      transformResponse: (response: { data: any[] }) => response.data || [],
      providesTags: ['Blacklist'],
    }),

    // --- SPECIAL ROLE ASSIGNMENTS ---
    getSpecialRoleAssignments: builder.query<any[], number | void>({
      query: (operationId) => `special-roles/assignments${operationId ? `?operation_id=${operationId}` : ''}`,
      transformResponse: (response: { data: any[] }) => response.data || [],
      providesTags: ['SpecialRole'],
    }),

    createSpecialRoleAssignment: builder.mutation<any, { role: string; user_id: number; operation_id: number }>({
      query: (body) => ({
        url: 'special-roles/assignments',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['SpecialRole'],
    }),

    deleteSpecialRoleAssignment: builder.mutation<any, number>({
      query: (id) => ({
        url: `special-roles/assignments/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['SpecialRole'],
    }),

    // Designates a roster entry as the team lead for its role on its
    // operation (e.g. Access Control lead for this operation) — replaces
    // whoever previously held that lead for the same operation+role.
    setRosterLead: builder.mutation<any, number>({
      query: (id) => ({
        url: `special-roles/assignments/${id}/lead`,
        method: 'PATCH',
      }),
      invalidatesTags: ['SpecialRole'],
    }),

    unsetRosterLead: builder.mutation<any, number>({
      query: (id) => ({
        url: `special-roles/assignments/${id}/lead`,
        method: 'DELETE',
      }),
      invalidatesTags: ['SpecialRole'],
    }),

    // --- TRANSPORT UNIT ENDPOINTS ---
    // Dashboard
    getTransportDashboardOverview: builder.query<DashboardOverview, number>({
      query: (programId) => `transport/dashboard/overview?program_id=${programId}`,
      transformResponse: (response: { data: DashboardOverview }) => response.data,
      providesTags: (result, error, programId) => [{ type: 'TransportDashboard', id: programId }],
    }),

    // C2b: real, roster/operation-based org-wide compliance snapshot for
    // M&E's Compliance screen.
    getComplianceSummary: builder.query<OrgComplianceSummary, void>({
      query: () => 'performance/compliance-summary',
      transformResponse: (response: { data: OrgComplianceSummary }) => response.data,
    }),

    getMyTransportTeam: builder.query<TransportTeamGroup[], void>({
      query: () => 'transport/my-team',
      transformResponse: (response: { data: TransportTeamGroup[] }) => response.data || [],
      providesTags: [{ type: 'TransportDashboard' }],
    }),

    // Programs
    getTransportPrograms: builder.query<TransportProgram[], { status?: TransportProgramStatus; page?: number; limit?: number }>({
      query: (params) => ({
        url: 'transport/programs',
        params,
      }),
      transformResponse: (response: { data: TransportProgram[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'TransportProgram' as const, id })), { type: 'TransportProgram', id: 'LIST' }]
          : [{ type: 'TransportProgram', id: 'LIST' }],
    }),

    getTransportProgramById: builder.query<TransportProgram, number>({
      query: (id) => `transport/programs/${id}`,
      transformResponse: (response: { data: TransportProgram }) => response.data,
      providesTags: (result, error, id) => [{ type: 'TransportProgram', id }],
    }),

    createTransportProgram: builder.mutation<TransportProgram, CreateProgramPayload>({
      query: (body) => ({
        url: 'transport/programs',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'TransportProgram', id: 'LIST' }],
    }),

    // The server returns raw Operation rows here (name/id as a number, no
    // date/time/status display formatting) — not the shaped `Operation` type
    // the rest of the app uses, same as the raw shape `getOperations` above
    // also has to transform. Only `id`/`title` are actually used (the Create
    // Program screen's picker), but the fuller mapping keeps this
    // consistent with what `Operation` elsewhere in the app looks like.
    getProgramCreatableOperations: builder.query<Operation[], void>({
      query: () => 'transport/programs/creatable-operations',
      transformResponse: (response: { data: any[] }) => {
        const apiOperations = response.data || [];
        return apiOperations.map(
          (op: any): Operation => ({
            id: op.id.toString(),
            title: op.title || op.name,
            // The edit form needs the venue pin: without these an operation that
            // has a pin looked pin-less, and its pin could not be removed.
            venue_latitude: op.venue_latitude ?? null,
            venue_longitude: op.venue_longitude ?? null,
            venue_radius_m: op.venue_radius_m ?? null,
            event_date_raw: op.event_date,
            // See mapApiOperationToOperation above for why this reads the
            // literal calendar day instead of parsing event_date as UTC.
            date: op.date || (eventDateStringToLocalDate(op.event_date)?.toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            }) ?? ''),
            time: formatOperationTimeRange(op.start_time, op.end_time),
            start_time: op.start_time || undefined,
            end_time: op.end_time || undefined,
            end_date: op.end_date || null,
            location: op.location || op.venue,
            gideon: op.gideon_id
              ? (op.gideon ? `${op.gideon.firstname} ${op.gideon.lastname}` : `Gideon #${op.gideon_id}`)
              : 'Not Assigned',
            gideon_id: op.gideon_id || null,
            status:
              op.status === 'scheduled' ? 'Scheduled' : op.status === 'pending' ? 'Standby' :
              op.status === 'completed' ? 'Completed' :
              op.status === 'archived' ? 'Archived' :
              op.status === 'cancelled' ? 'Cancelled' : 'Active',
            status_raw: op.status,
            // C8b: was always "1 if there's a Gideon, else 0" - a placeholder, not a
  // real headcount. Now a real batch-computed count (see
  // usecase.attachPersonnelAndCheckinCounts on the backend).
  personnel: op.personnelCount || 0,
            incidents: op.incidentCount || 0,
            checkins: op.checkinCount || 0,
            event_summary: op.event_summary || null,
            created_at: op.created_at,
          })
        );
      },
    }),

    // Coordinators / conductors on one PROGRAM's staff list (the route pickers).
    getEligibleCoordinators: builder.query<User[], number>({
      query: (programId) => `transport/programs/${programId}/eligible-coordinators`,
      transformResponse: (response: { data: User[] }) => response.data || [],
      providesTags: (result, error, programId) => [{ type: 'TransportProgram', id: `STAFF-${programId}` }],
    }),

    getEligibleConductors: builder.query<User[], number>({
      query: (programId) => `transport/programs/${programId}/eligible-conductors`,
      transformResponse: (response: { data: User[] }) => response.data || [],
      providesTags: (result, error, programId) => [{ type: 'TransportProgram', id: `STAFF-${programId}` }],
    }),

    // Everyone on a program's staff list, with their transport role.
    getProgramStaff: builder.query<ProgramStaffMember[], number>({
      query: (programId) => `transport/programs/${programId}/staff`,
      transformResponse: (response: { data: ProgramStaffMember[] }) => response.data || [],
      providesTags: (result, error, programId) => [{ type: 'TransportProgram', id: `STAFF-${programId}` }],
    }),

    // Accounts holding a transport role - who a Lead can add to a program.
    getTransportStaffPool: builder.query<User[], string>({
      query: (role) => `transport/staff-pool?role=${role}`,
      transformResponse: (response: { data: any[] }) =>
        (response.data || []).map((u: any) => ({ ...u, id: u.id, name: `${u.firstname || ''} ${u.lastname || ''}`.trim() || u.user_name })),
    }),

    addProgramStaff: builder.mutation<void, { programId: number; user_id: number; role: string }>({
      query: ({ programId, ...body }) => ({ url: `transport/programs/${programId}/staff`, method: 'POST', body }),
      invalidatesTags: (result, error, { programId }) => [
        { type: 'TransportProgram', id: `STAFF-${programId}` },
        { type: 'TransportDashboard' },
      ],
    }),

    removeProgramStaff: builder.mutation<void, { programId: number; user_id: number; role: string }>({
      query: ({ programId, user_id, role }) => ({ url: `transport/programs/${programId}/staff/${user_id}?role=${role}`, method: 'DELETE' }),
      invalidatesTags: (result, error, { programId }) => [
        { type: 'TransportProgram', id: `STAFF-${programId}` },
        { type: 'TransportDashboard' },
      ],
    }),


    updateTransportProgramStatus: builder.mutation<TransportProgram, { id: number; status: TransportProgramStatus }>({
      query: ({ id, status }) => ({
        url: `transport/programs/${id}/status`,
        method: 'PUT',
        body: { status },
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'TransportProgram', id },
        { type: 'TransportDashboard', id },
      ],
    }),


    // Routes

    getTransportRoutesByProgram: builder.query<TransportRoute[], number>({
      query: (programId) => `transport/programs/${programId}/routes`,
      transformResponse: (response: { data: TransportRoute[] }) => response.data || [],
      providesTags: (result, error, programId) => [{ type: 'TransportRoute', id: `PROGRAM_${programId}` }],
    }),

    createTransportRoute: builder.mutation<TransportRoute, CreateTransportRoutePayload>({
      query: (body) => ({
        url: 'transport/routes',
        method: 'POST',
        body,
      }),
      invalidatesTags: (result, error, body) => [
        { type: 'TransportRoute', id: 'LIST' },
        'TransportDashboard',
        { type: 'TransportRoute', id: `PROGRAM_${body.program_id}` },
      ],
    }),

    getTransportRouteById: builder.query<RouteDetailData, number>({
      query: (id) => `transport/routes/${id}`,
      transformResponse: (response: { data: RouteDetailData }) => response.data,
      providesTags: (result, error, id) => [{ type: 'TransportRoute', id }],
    }),



    updateTransportRouteStatus: builder.mutation<TransportRoute, { id: number; status: TransportRouteStatus }>({
      query: ({ id, status }) => ({
        url: `transport/routes/${id}/status`,
        method: 'PUT',
        body: { status },
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'TransportRoute', id }, 'TransportRoute', 'TransportDashboard'],
    }),

    pauseTransportRoute: builder.mutation<void, { id: number; reason: string }>({
      query: ({ id, reason }) => ({
        url: `transport/routes/${id}/pause`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'TransportRoute', id }, 'TransportRoute', 'TransportDashboard'],
    }),

    resumeTransportRoute: builder.mutation<void, number>({
      query: (id) => ({
        url: `transport/routes/${id}/resume`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'TransportRoute', id }, 'TransportRoute', 'TransportDashboard'],
    }),


    // Coordinators
    getMyAssignedRoute: builder.query<CoordinatorAssignedRoute, void>({
      query: () => 'transport/coordinator/my-route',
      transformResponse: (response: { data: CoordinatorAssignedRoute }) => response.data,
      // Tag by this route's own id (route_id) plus LIST — the previous bare
      // 'TransportRoute' tag matched neither the per-id invalidations
      // (update/status/pause/resume) nor the LIST ones (create/delete), so
      // a coordinator's "my route" view never reflected a pause/resume/
      // status change.
      providesTags: (result) =>
        result
          ? [{ type: 'TransportRoute', id: result.route_id }, { type: 'TransportRoute', id: 'LIST' }]
          : [{ type: 'TransportRoute', id: 'LIST' }],
    }),

    submitCoordinatorData: builder.mutation<void, { routeId: number; payload: SubmitCoordinatorDataPayload }>({
      query: ({ routeId, payload }) => ({
        url: `transport/coordinator/routes/${routeId}/data`,
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: (result, error, { routeId }) => [
        { type: 'TransportRoute', id: routeId },
        { type: 'TransportDashboard' },
      ],
    }),

    getTransportMessages: builder.query<TransportMessage[], number>({
      query: (routeId) => `transport/routes/${routeId}/messages`,
      transformResponse: (response: { data: TransportMessage[] }) => response.data || [],
      providesTags: (result, error, routeId) => [{ type: 'TransportRoute', id: `MESSAGES_${routeId}` }],
    }),

    submitTransportMessage: builder.mutation<TransportMessage, { route_id: number; type: string; content: string }>({
      query: (body) => ({
        url: 'transport/messages',
        method: 'POST',
        body,
      }),
      invalidatesTags: (result, error, body) => [{ type: 'TransportRoute', id: `MESSAGES_${body.route_id}` }],
    }),

    assignCoordinator: builder.mutation<void, { routeId: number; coordinatorId: number }>({
      query: ({ routeId, coordinatorId }) => ({
        url: `transport/routes/${routeId}/coordinators`,
        method: 'POST',
        body: { coordinator_id: coordinatorId },
      }),
      invalidatesTags: (result, error, { routeId }) => [
        { type: 'TransportRoute', id: routeId },
        { type: 'TransportRoute', id: 'LIST' },
        'TransportRoute',
      ],
    }),

    // Route conductor roster - many conductors per route (see
    // RouteConductorAssignment), distinct from the single coordinator above.
    getRouteConductors: builder.query<RouteConductorAssignment[], number>({
      query: (routeId) => `transport/routes/${routeId}/conductors`,
      transformResponse: (response: { data: RouteConductorAssignment[] }) => response.data || [],
      providesTags: (result, error, routeId) => [{ type: 'TransportRoute', id: `CONDUCTORS_${routeId}` }],
    }),

    assignRouteConductor: builder.mutation<void, { routeId: number; conductorId: number }>({
      query: ({ routeId, conductorId }) => ({
        url: `transport/routes/${routeId}/conductors`,
        method: 'POST',
        body: { conductor_id: conductorId },
      }),
      invalidatesTags: (result, error, { routeId }) => [{ type: 'TransportRoute', id: `CONDUCTORS_${routeId}` }],
    }),

    removeRouteConductor: builder.mutation<void, { routeId: number; conductorId: number }>({
      query: ({ routeId, conductorId }) => ({
        url: `transport/routes/${routeId}/conductors/${conductorId}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, { routeId }) => [{ type: 'TransportRoute', id: `CONDUCTORS_${routeId}` }],
    }),

    getMyConductorRoutes: builder.query<RouteConductorAssignment[], void>({
      query: () => 'transport/conductor/my-routes',
      transformResponse: (response: { data: RouteConductorAssignment[] }) => response.data || [],
      providesTags: [{ type: 'TransportRoute', id: 'MY_CONDUCTOR_ROUTES' }],
    }),


    // Fleet/Vehicles
    getTransportVehicles: builder.query<TransportVehicle[], { is_active?: boolean; page?: number; limit?: number }>({
      query: (params) => ({
        url: 'transport/fleet/vehicles',
        params,
      }),
      transformResponse: (response: { data: TransportVehicle[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'TransportVehicle' as const, id })), { type: 'TransportVehicle', id: 'LIST' }]
          : [{ type: 'TransportVehicle', id: 'LIST' }],
    }),

    getTransportVehicleById: builder.query<TransportVehicle, number>({
      query: (id) => `transport/fleet/vehicles/${id}`,
      transformResponse: (response: { data: TransportVehicle }) => response.data,
      providesTags: (result, error, id) => [{ type: 'TransportVehicle', id }],
    }),

    getTransportVehicleHistory: builder.query<VehicleHistoryView, number>({
      query: (id) => `transport/fleet/vehicles/${id}/history`,
      transformResponse: (response: { data: VehicleHistoryView }) => response.data,
      providesTags: (result, error, id) => [{ type: 'TransportVehicle', id: `HISTORY_${id}` }],
    }),


    updateTransportVehicle: builder.mutation<TransportVehicle, { id: number; payload: Partial<CreateTransportVehiclePayload> }>({
      query: ({ id, payload }) => ({
        url: `transport/fleet/vehicles/${id}`,
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'TransportVehicle', id }],
    }),

    createTransportVehicle: builder.mutation<TransportVehicle, CreateTransportVehiclePayload>({
      query: (body) => ({
        url: 'transport/fleet/vehicles',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'TransportVehicle', id: 'LIST' }],
    }),


    // Vehicle Assignments
    assignVehicleToRoute: builder.mutation<VehicleAssignment, AssignVehiclePayload>({
      query: (body) => ({
        url: 'transport/vehicle-assignments',
        method: 'POST',
        body,
      }),
      invalidatesTags: (result, error, body) => [
        { type: 'VehicleAssignment', id: 'LIST' },
        'VehicleAssignment',
        'TransportRoute',
        'TransportDashboard',
        { type: 'TransportRoute', id: body.route_id },
      ],
    }),

    getVehicleAssignmentsByRoute: builder.query<VehicleAssignment[], { routeId: number; isReturn?: boolean }>({
      query: ({ routeId, isReturn }) => ({
        url: `transport/routes/${routeId}/vehicles`,
        params: isReturn !== undefined ? { is_return: isReturn } : undefined,
      }),
      transformResponse: (response: { data: VehicleAssignment[] }) => response.data || [],
      providesTags: (result, error, { routeId }) => [{ type: 'VehicleAssignment', id: `ROUTE_${routeId}` }],
    }),

    getVehicleAssignmentsByProgram: builder.query<VehicleAssignment[], number>({
      query: (programId) => `transport/programs/${programId}/vehicle-assignments`,
      transformResponse: (response: { data: VehicleAssignment[] }) => response.data || [],
      providesTags: [{ type: 'VehicleAssignment', id: 'LIST' }],
    }),



    // Alerts
    // B13b: a single alert by id, for a transport_alert notification's deep
    // link - the alert list below is scoped to one program at a time, but a
    // notification can point at an alert outside whichever program happens
    // to be "active" right now.
    getTransportAlert: builder.query<TransportAlert, number>({
      query: (alertId) => `transport/alerts/${alertId}`,
      transformResponse: (response: { data: TransportAlert }) => response.data,
      providesTags: (result, error, id) => [{ type: 'TransportAlert', id }],
    }),

    getTransportAlerts: builder.query<TransportAlert[], { programId: number; isResolved?: boolean; severity?: string; page?: number; limit?: number }>({
      // The server reads is_resolved (snake_case); sending isResolved was silently
      // ignored, so "open only" screens showed resolved alerts too.
      query: ({ programId, isResolved, ...rest }) => ({
        url: `transport/alerts/program/${programId}`,
        params: { ...rest, ...(isResolved !== undefined ? { is_resolved: isResolved } : {}) },
      }),
      transformResponse: (response: { data: TransportAlert[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'TransportAlert' as const, id })), { type: 'TransportAlert', id: 'LIST' }]
          : [{ type: 'TransportAlert', id: 'LIST' }],
    }),


    createTransportAlert: builder.mutation<TransportAlert, CreateAlertPayload>({
      query: (body) => ({
        url: 'transport/alerts',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'TransportAlert', id: 'LIST' }],
    }),

    resolveTransportAlert: builder.mutation<TransportAlert, { alertId: number; payload: ResolveAlertPayload }>({
      query: ({ alertId, payload }) => ({
        url: `transport/alerts/${alertId}/resolve`,
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: (result, error, { alertId }) => [
        { type: 'TransportAlert', id: alertId },
        { type: 'TransportAlert', id: 'LIST' },
      ],
    }),

    markTransportAlertInProgress: builder.mutation<void, number>({
      query: (alertId) => ({
        url: `transport/alerts/${alertId}/in-progress`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [
        { type: 'TransportAlert', id },
        { type: 'TransportAlert', id: 'LIST' },
      ],
    }),

    escalateTransportAlert: builder.mutation<void, number>({
      query: (alertId) => ({
        url: `transport/alerts/${alertId}/escalate`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [
        { type: 'TransportAlert', id },
        { type: 'TransportAlert', id: 'LIST' },
      ],
    }),









    // Return Transport




    // Operations Log
    getTransportOperationsLog: builder.query<TransportOperationsLog[], { entityType?: string; entityId?: number; page?: number; limit?: number }>({
      query: (params) => ({
        url: 'transport/operations-log',
        params,
      }),
      transformResponse: (response: { data: TransportOperationsLog[] }) => response.data || [],
    }),

    // Vehicle Requests (Coordinator <-> Dispatcher)
    createVehicleRequest: builder.mutation<VehicleRequest, CreateVehicleRequestPayload>({
      query: (body) => ({
        url: 'transport/vehicle-requests',
        method: 'POST',
        body,
      }),
      invalidatesTags: (result, error, body) => [
        { type: 'VehicleRequest', id: 'LIST' },
        { type: 'VehicleRequest', id: `ROUTE_${body.route_id}` },
      ],
    }),

    getPendingVehicleRequests: builder.query<VehicleRequest[], void>({
      query: () => 'transport/vehicle-requests/pending',
      transformResponse: (response: { data: VehicleRequest[] }) => response.data || [],
      providesTags: [{ type: 'VehicleRequest', id: 'LIST' }],
    }),

    getVehicleRequestsByRoute: builder.query<VehicleRequest[], number>({
      query: (routeId) => `transport/routes/${routeId}/vehicle-requests`,
      transformResponse: (response: { data: VehicleRequest[] }) => response.data || [],
      providesTags: (result, error, routeId) => [{ type: 'VehicleRequest', id: `ROUTE_${routeId}` }],
    }),

    fulfillVehicleRequest: builder.mutation<VehicleRequest, { id: number; payload: FulfillVehicleRequestPayload }>({
      query: ({ id, payload }) => ({
        url: `transport/vehicle-requests/${id}/fulfill`,
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: [
        { type: 'VehicleRequest', id: 'LIST' },
        { type: 'VehicleAssignment', id: 'LIST' },
        'VehicleAssignment',
        'TransportDashboard',
      ],
    }),

    // Conductor Workflow
    // Conductor self-check-in - "I'm on this vehicle now", not assigned by
    // someone else. Replaces the old coordinator-assigns-conductor-to-a-
    // vehicle-ahead-of-time flow.
    checkInConductor: builder.mutation<void, { assignmentId: number }>({
      query: ({ assignmentId }) => ({
        url: `transport/vehicle-assignments/${assignmentId}/checkin`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, { assignmentId }) => [
        { type: 'VehicleAssignment', id: assignmentId },
        { type: 'VehicleAssignment', id: 'LIST' },
        'VehicleAssignment',
        { type: 'TransportRoute', id: 'MY_CONDUCTOR_ROUTES' },
      ],
    }),

    submitConductorReport: builder.mutation<void, { assignmentId: number; payload: ConductorReportPayload }>({
      query: ({ assignmentId, payload }) => ({
        url: `transport/vehicle-assignments/${assignmentId}/conductor-report`,
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: (result, error, { assignmentId }) => [
        { type: 'VehicleAssignment', id: assignmentId },
        { type: 'VehicleAssignment', id: 'LIST' },
        'VehicleAssignment',
        'TransportDashboard',
      ],
    }),

    getMyConductorAssignments: builder.query<VehicleAssignment[], void>({
      query: () => 'transport/conductor/my-assignments',
      transformResponse: (response: { data: VehicleAssignment[] }) => response.data || [],
      providesTags: [{ type: 'VehicleAssignment', id: 'MY_CONDUCTOR' }],
    }),

    // Performance Endpoints

    // Lost Pass Request Endpoints







    // VIP VEHICLES ---
    getVipVehicles: builder.query<VipVehicle[], void>({
      query: () => 'access_control/vip-vehicles',
      transformResponse: (response: { data: VipVehicle[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'VipVehicle' as const, id })), { type: 'VipVehicle', id: 'LIST' }]
          : [{ type: 'VipVehicle', id: 'LIST' }],
    }),

    getVipVehicleById: builder.query<VipVehicle, number>({
      query: (id) => `access_control/vip-vehicles/${id}`,
      transformResponse: (response: { data: VipVehicle }) => response.data,
      providesTags: (result, error, id) => [{ type: 'VipVehicle', id }],
    }),

    // The merged VIP form's edit-mode lookup: does this VIP already have a
    // linked vehicle? A real "not found" is an ordinary outcome (most VIPs
    // have no vehicle) - the caller checks isError, not a thrown failure.
    getVipVehicleByMember: builder.query<VipVehicle, number>({
      query: (memberId) => `access_control/vip-vehicles/member/${memberId}`,
      transformResponse: (response: { data: VipVehicle }) => response.data,
      providesTags: (result, error, memberId) => [{ type: 'VipVehicle', id: `MEMBER_${memberId}` }],
    }),


    createVipVehicle: builder.mutation<VipVehicle, CreateVipVehiclePayload>({
      query: (payload) => ({
        url: 'access_control/vip-vehicles',
        method: 'POST',
        body: payload,
      }),
      // Every sibling VipVehicle read endpoint unwraps the server's
      // {success, data, message} envelope — this one didn't, so callers got
      // the envelope itself as "the vehicle" and vehicle.id was undefined,
      // sending the very next request (mark entry) to
      // /vip-vehicles/undefined/entry.
      transformResponse: (response: { data: VipVehicle }) => response.data,
      invalidatesTags: [{ type: 'VipVehicle', id: 'LIST' }, 'VipVehicle'],
    }),

    updateVipVehicle: builder.mutation<VipVehicle, UpdateVipVehiclePayload>({
      query: ({ id, ...payload }) => ({
        url: `access_control/vip-vehicles/${id}`,
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'VipVehicle', id }, { type: 'VipVehicle', id: 'LIST' }, 'VipVehicle'],
    }),

    deleteVipVehicle: builder.mutation<void, number>({
      query: (id) => ({
        url: `access_control/vip-vehicles/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'VipVehicle', id: 'LIST' }],
    }),

    markVipVehicleEntry: builder.mutation<VipVehicle, { id: number; payload?: MarkVehicleEntryExitPayload }>({
      query: ({ id, payload }) => ({
        url: `access_control/vip-vehicles/${id}/entry`,
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'VipVehicle', id }, { type: 'VipVehicle', id: 'LIST' }, { type: 'VipVehicle', id: 'ON_PREMISES' }],
    }),

    markVipVehicleExit: builder.mutation<VipVehicle, { id: number; payload?: MarkVehicleEntryExitPayload }>({
      query: ({ id, payload }) => ({
        url: `access_control/vip-vehicles/${id}/exit`,
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'VipVehicle', id }, { type: 'VipVehicle', id: 'LIST' }, { type: 'VipVehicle', id: 'ON_PREMISES' }],
    }),

    blockVipVehicle: builder.mutation<VipVehicle, { id: number; reason?: string }>({
      query: ({ id, reason }) => ({
        url: `access_control/vip-vehicles/${id}/block`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'VipVehicle', id }, { type: 'VipVehicle', id: 'LIST' }],
    }),

    unblockVipVehicle: builder.mutation<VipVehicle, number>({
      query: (id) => ({
        url: `access_control/vip-vehicles/${id}/unblock`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'VipVehicle', id }, { type: 'VipVehicle', id: 'LIST' }],
    }),


    getVipVehicleActivities: builder.query<VipVehicleActivity[], number>({
      query: (vehicleId) => `access_control/vip-vehicles/${vehicleId}/activities`,
      transformResponse: (response: { data: VipVehicleActivity[] }) => response.data || [],
      providesTags: (result, error, vehicleId) => [{ type: 'VipVehicle', id: `ACTIVITIES_${vehicleId}` }],
    }),

    // endpoints go above this line
  }),
});

export const {
    useUpdateDepartmentMutation,
    useUpdateWorkforceMutation,
  useGetUserCountsQuery,
  useGetUsersQuery,
  useGetUsersForExportQuery,
  useSearchUsersQuery,
  useGetChatUsersQuery,
  useGetChatConversationsQuery,
  useCreateDirectChatMutation,
  useCreateGroupChatMutation,
  useGetChatMessagesQuery,
  useSendChatMessageMutation,
  useMarkChatConversationReadMutation,
  useDeleteChatConversationMutation,
  useCreateUserMutation,
  useUpdateUserMutation,
  useDeleteUserMutation,
  useResetUserPasswordMutation,
  useUpdateOperationMutation,
  useDeleteOperationMutation,
  useGetOperationPurgePreviewQuery,
  usePurgeOperationMutation,
  useUpdateZoneMutation,
  useDeleteZoneMutation,
  useUploadUsersCsvMutation,
  useGetBulkUserImportJobQuery,
  // Operations
  useGetOperationsQuery,
  useGetOperationsForExportQuery,
  useCreateOperationMutation,
  useAttachGideonToOperationMutation,
  useAddEventSummaryMutation,
  useGetZonesQuery,
  useCreateZoneMutation,
  // Roles
  useGetRolesQuery,
  useUpdateUserRolesMutation,
  useRegisterPushTokenMutation,
  useCreateBroadcastMutation,
  useGetBroadcastReceiptsQuery,
  useRecallBroadcastMutation,
  useGetBroadcastsQuery,
  useGetWorkforceQuery,
  useSearchWorkforceQuery,
  useCreateWorkforceMutation,
  useDeleteWorkforceMutation,
  useRevokeWorkforceIdMutation,
  useGetDepartmentsQuery,
  useSearchDepartmentsQuery,
  useCreateDepartmentMutation,
  useDeleteDepartmentMutation,
  useGetRegionsQuery,
  useCreateRegionMutation,
  useUpdateRegionMutation,
  useDeleteRegionMutation,
  useGetOrganizationsQuery,
  useSearchOrganizationsQuery,
  useCreateOrganizationMutation,
  useUpdateOrganizationMutation,
  useDeleteOrganizationMutation,
  useGetIdSlotsQuery,
  useGetIdSlotHistoryQuery,
  useGetUsersLocationsQuery,
  useGetUserLocationHistoryQuery,
  useUpdateUserLocationMutation,
  useUpdateUserPhotoMutation,
  useUploadWorkforceCsvMutation,
  useGetWorkforceUploadJobQuery,
  useGetDashboardStatsQuery,
  useGetUserInfoQuery,
  useCreateTrainingMutation,
  useGetAdminTrainingsQuery,
  useGetUnitTrainingsQuery,
  useGetAuditLogsQuery,
  useGetAllAuditLogsQuery,
  // Traffic Control
  useCheckPlateQuery,
  useLazyCheckPlateQuery, // <-- *** THIS IS THE FIX ***
  useGetParkingZonesQuery,
  useAssignParkingZoneMutation,
  useGetVehiclesQuery,
  useUpdateParkingZoneCapacityMutation,
  useSetParkingZoneOpenMutation,
  useCreateParkingZoneMutation,
  useUpdateParkingZoneCountMutation,
  useMarkParkingZoneFullMutation,
  useReopenParkingZoneMutation,
  useGetParkingZoneHistoryQuery,
  useGetZoneOfficersQuery,
  useGetMyZoneAssignmentQuery,
  useGetEligibleZoneOfficersQuery,
  useAssignZoneOfficerMutation,
  useRemoveZoneOfficerMutation,
  useGetCurrentlyParkedTrafficQuery,
  useRecordTrafficParkingMutation,
  useUpdateParkingStatusMutation,
  // Incidents
  useReportIncidentMutation,
  useGetIncidentsQuery,
  useGetMyLeadershipDashboardQuery,
  useGetMyTeammatesQuery,
  useGetOversightTeamsQuery,
  useLazyGetSpecialRoleAssignmentsQuery,
  useGetOperationMapQuery,
  useGetNearestRespondersQuery,
  useGetOperationTrailQuery,
  useFindPersonQuery,
  useGetRoutineChecksQuery,
  useLazyGetRoutineChecksQuery,
  useCreateRoutineCheckMutation,
  useGetRoutineCheckAskOptionsQuery,
  useGetGuideMeQuery,
  useGetGuideTopicQuery,
  useAskGuideQuery,
  useSaveGuideQuestionMutation,
  useGetTutorLessonsQuery,
  useGetTutorLessonQuery,
  useStartTutorLessonMutation,
  useGetTutorActiveQuery,
  useAdvanceTutorMutation,
  useAnswerTutorMutation,
  useStopTutorMutation,
  useGetTutorNextQuery,
  useGetTutorHistoryQuery,
  useTutorFirstDayOfferedMutation,
  useTutorFirstDayDismissMutation,
  useSendAssistantMessageMutation,
  useGetAnalyticsOverviewQuery,
  useGetCheckInPhoneQuery,
  useResetCheckInPhoneMutation,
  useGetFindingsQuery,
  useGetFindingsSummaryQuery,
  useGetFindingQuery,
  useAcknowledgeFindingMutation,
  useResolveFindingMutation,
  useRunFindingsNowMutation,
  useGetFindingChecksQuery,
  useSetFindingCheckMutation,
  useResetFindingCheckMutation,
  useGetFindingsMorningQuery,
  useGetFindingsDigestQuery,
  useSetFindingsDigestMutation,
  useSendFindingsDigestTestMutation,
  useGetInsightsMetricsQuery,
  useGetInsightsOverviewQuery,
  useBuildInsightsChartMutation,
  useGetSecBriefQuery,
  useSearchSecRecordsQuery,
  useGetSecPeopleQuery,
  useGetSecUsersQuery,
  useGetSecPersonAttendanceQuery,
  useGetSecOperationChoicesQuery,
  useGetSecOperationsAttendanceQuery,
  useGetSecOperationAttendanceQuery,
  useGetSecRollCallsQuery,
  useGetSecRollCallQuery,
  useStartSecRollCallMutation,
  useMarkSecRollMutation,
  useMarkSecRollGuestMutation,
  useMarkAllSecRollMutation,
  useRemoveSecRollEntryMutation,
  useCloseSecRollMutation,
  useReopenSecRollMutation,
  useGetSecMeetingsQuery,
  useGetSecMeetingQuery,
  useCreateSecMeetingMutation,
  useEditSecMeetingMutation,
  useMarkSecMeetingHeldMutation,
  useLazyGetSecMeetingBriefQuery,
  useRemindSecPendingMutation,
  useCancelSecMeetingMutation,
  useGetSecInvitationsQuery,
  useReplySecMeetingMutation,
  useBuildSecMinutesMutation,
  useGetSecMinutesQuery,
  useGetSecMinuteQuery,
  useWithdrawSecMinuteMutation,
  useGetSecActionsQuery,
  useSetSecDependencyMutation,
  useGetSecMattersQuery,
  useGetSecMatterQuery,
  useLazyGetSecMatterQuery,
  useOpenSecMatterMutation,
  useLinkSecMatterMutation,
  useCloseSecMatterMutation,
  useGetMySecActionsQuery,
  useAddSecActionMutation,
  useDoneSecActionMutation,
  useReassignSecActionMutation,
  useWithdrawSecActionMutation,
  useGetSecTemplatesQuery,
  useGetSecDocumentsQuery,
  useGetSecDocumentQuery,
  useDraftSecDocumentMutation,
  useUpdateSecDocumentMutation,
  useSubmitSecDocumentMutation,
  useApproveSecDocumentMutation,
  useReturnSecDocumentMutation,
  useWithdrawSecDocumentMutation,
  useSendSecNoticeMutation,
  useGetSecNoticesQuery,
  useGetSecNoticeReadersQuery,
  useRemindSecNoticeMutation,
  useGetMySecNoticesQuery,
  useReadSecNoticeMutation,
  useGetSecRegisterQuery,
  useLogSecIncomingMutation,
  useSetSecRegisterPhotoMutation,
  useUpdateSecRegisterMutation,
  useRemindSecRegisterMutation,
  useWithdrawSecRegisterMutation,
  useGetSecLibraryQuery,
  useAddSecLibraryMutation,
  useReviseSecLibraryMutation,
  useGetSecOperationFileQuery,
  useGetMySecSummaryQuery,
  useGetMySecLettersQuery,
  useGetMySecLetterQuery,
  useReadSecLetterMutation,
  usePreviewSecAudienceMutation,
  useGetInventoryItemsQuery,
  useAddInventoryStockMutation,
  useIssueInventoryMutation,
  useReturnInventoryMutation,
  useUndoInventoryMutation,
  useGetInventoryPeopleQuery,
  useGetInventoryPersonQuery,
  useGetHandOutOptionsQuery,
  useHandOutInventoryMutation,
  useReturnManyInventoryMutation,
  useMarkInventoryLostMutation,
  useRenameInventoryItemMutation,
  useSetInventoryCountMutation,
  useGetInventoryPurchasesQuery,
  useGetInventoryAttentionQuery,
  useGetInventoryRequestsQuery,
  useDecideInventoryRequestMutation,
  useGetInventoryHoldersQuery,
  useGetInventoryPatternsQuery,
  useGetInventoryReadinessQuery,
  useGetPendingHandoversQuery,
  useConfirmHandoverMutation,
  useGetEquipmentRequestOptionsQuery,
  useGetMyEquipmentRequestsQuery,
  useAskForEquipmentMutation,
  useMarkEquipmentReceivedMutation,
  useGetRoutineCheckRequestsQuery,
  useCreateRoutineCheckRequestMutation,
  useSendHeartbeatMutation,
  useGetOnlineUserIdsQuery,
  useGetLastActiveQuery,
  useGetMyAttendanceQuery,
  useGetAttendanceQuery,
  useCheckInMutation,
  useCheckOutMutation,
  useGetAllIncidentsForExportQuery,
  useGetRecurringRiskPatternsQuery,
  useGetIncidentsByUserQuery,
  useGetAssignedIncidentsQuery,
  useGetIncidentsByUnitQuery,
  useGetIncidentsByTeamLeadQuery,
  useEscalateIncidentToAdminMutation,
  useEscalateIncidentToQRFMutation,
  useReassignIncidentMutation,
  useUpdateIncidentStatusMutation,
  // Crowd Control
  useEscalateCrowdControlSeverityMutation,
  useAddCrowdControlNoteMutation,
  useUploadCrowdControlMediaMutation,
  useReportCrowdControlIncidentMutation,
  // QRF
  useGetQRFAssignedIncidentsQuery,
  useGetQRFEscalationQueueQuery,
  useGetRoleEscalationQueueQuery,
  useGetClosedTodayIncidentsQuery,
  useAcceptIncidentMutation,
  useReleaseIncidentMutation,
  useUploadIncidentMediaMutation,
  useMarkEnRouteMutation,
  useMarkOnSceneMutation,
  useCloseIncidentMutation,
  useAddIncidentNoteMutation,
  useAttachIncidentMediaMutation,
 // Lost & Found
  useCreateLostFoundItemMutation,
  useGetLostFoundItemsQuery,
  useGetLostFoundItemByIdQuery,
  useClaimLostFoundItemMutation,

  // Shifts
  useGetShiftsQuery,
  useGetShiftsByUserQuery,
  useAssignShiftMutation,
  useBatchCreateShiftsMutation,
  useBatchDeleteShiftsMutation,
  useBatchCompleteShiftsMutation,

  // Escalations
  useGetEscalationsQuery,

  // Blacklist
  useAddToBlacklistMutation,
  useGetBlacklistQuery,
  useCheckBlacklistQuery,
  useRemoveFromBlacklistMutation,
  useUpdateBlacklistMutation,
  useSearchBlacklistOtherUsersQuery,
  useCreateBlacklistOtherUserMutation,
  useLinkIncidentToBlacklistMutation,
  useUploadBlacklistCsvMutation,
  useGetBulkBlacklistImportJobQuery,

  // Transport Unit
  useGetTransportDashboardOverviewQuery,
  useGetComplianceSummaryQuery,
  useGetTransportProgramsQuery,
  useGetTransportProgramByIdQuery,
  useCreateTransportProgramMutation,
  useUpdateTransportProgramStatusMutation,
  useGetProgramCreatableOperationsQuery,
  useGetMyTransportTeamQuery,
  useGetEligibleCoordinatorsQuery,
  useGetEligibleConductorsQuery,
  useGetProgramStaffQuery,
  useGetTransportStaffPoolQuery,
  useAddProgramStaffMutation,
  useRemoveProgramStaffMutation,
  useGetTransportRoutesByProgramQuery,
  useCreateTransportRouteMutation,
  useGetTransportRouteByIdQuery,
  useUpdateTransportRouteStatusMutation,
  usePauseTransportRouteMutation,
  useResumeTransportRouteMutation,
  useGetMyAssignedRouteQuery,
  useSubmitCoordinatorDataMutation,
  useAssignCoordinatorMutation,
  useGetRouteConductorsQuery,
  useAssignRouteConductorMutation,
  useRemoveRouteConductorMutation,
  useGetMyConductorRoutesQuery,
  useGetTransportVehiclesQuery,
  useGetTransportVehicleByIdQuery,
  useGetTransportVehicleHistoryQuery,
  useUpdateTransportVehicleMutation,
  useCreateTransportVehicleMutation,
  useAssignVehicleToRouteMutation,
  useGetVehicleAssignmentsByRouteQuery,
  useGetVehicleAssignmentsByProgramQuery,
  useCreateVehicleRequestMutation,
  useGetPendingVehicleRequestsQuery,
  useGetVehicleRequestsByRouteQuery,
  useFulfillVehicleRequestMutation,
  useCheckInConductorMutation,
  useSubmitConductorReportMutation,
  useGetMyConductorAssignmentsQuery,
  useGetTransportAlertQuery,
  useGetTransportAlertsQuery,
  useCreateTransportAlertMutation,
  useResolveTransportAlertMutation,
  useMarkTransportAlertInProgressMutation,
  useGetTransportOperationsLogQuery,
  useGetTransportMessagesQuery,
  useSubmitTransportMessageMutation,
  useEscalateTransportAlertMutation,

  // Badges
  useGetBadgesQuery,
  // VIP Passes
  useCreateVipMemberMutation,
  useGetVipMemberByIdQuery,
  useGetVipMembersQuery,
  useSearchVipMembersQuery,
  useUpdateVipMemberMutation,
  useDeleteVipMemberMutation,
  useFlagVipMemberMutation,
  useUnflagVipMemberMutation,
  useCheckInVipMemberMutation,
  useCheckOutVipMemberMutation,
  useGetVipVisitHistoryQuery,
  useGetVipVisitReportQuery,
  // Lost Pass Request
  // Rule Engine
  useGetTriggersQuery,
  useCreateTriggerMutation,
  useUpdateTriggerMutation,
  useDeleteTriggerMutation,
  useGetTriggerLogsQuery,
  useGetSpecialRoleAssignmentsQuery,
  useCreateSpecialRoleAssignmentMutation,
  useDeleteSpecialRoleAssignmentMutation,
  useSetRosterLeadMutation,
  useUnsetRosterLeadMutation,
  // VIP Vehicles
  useGetVipVehiclesQuery,
  useGetVipVehicleByIdQuery,
  useGetVipVehicleByMemberQuery,
  useCreateVipVehicleMutation,
  useUpdateVipVehicleMutation,
  useDeleteVipVehicleMutation,
  useMarkVipVehicleEntryMutation,
  useMarkVipVehicleExitMutation,
  useBlockVipVehicleMutation,
  useUnblockVipVehicleMutation,
  useGetVipVehicleActivitiesQuery,
  // Operations: search / archive / linked reports
  useSearchOperationsQuery,
  useArchiveOperationMutation,
  useCancelOperationMutation,
  useReactivateOperationMutation,
  useEndOperationNowMutation,
  useStartOperationNowMutation,
  useGetOperationReportsQuery,
  useGetOperationIncidentsOversightQuery,
  useGetIncidentByIdQuery,
  useGetGideonOperationsQuery,
  useSendOperationReportMutation,
  // Real server-side notifications
  useGetAppNotificationsQuery,
  useMarkAppNotificationReadMutation,
  useMarkAllAppNotificationsReadMutation,
  useDismissAppNotificationMutation,
  useRestoreAppNotificationMutation,
  useClearReadAppNotificationsMutation,
  useRemoveBroadcastForEveryoneMutation,
  // Shift check-in/check-out
  useStartShiftMutation,
  useEndShiftMutation,
  useGetOnDutyPersonnelQuery,
  // Self-service password change
  useLogoutUserMutation,
  useChangePasswordMutation,
} = apiSlice;
