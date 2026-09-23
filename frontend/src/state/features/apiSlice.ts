import { createApi } from '@reduxjs/toolkit/query/react';
// `apiClient` is dynamically imported inside `axiosBaseQuery` to avoid circular imports
import {
  User,
  UserRole,
  Notification,
  AppNotification,
  Unit,
  SubUnit,
  NewSubUnitPayload,
  UpdateSubUnitPayload,
  Workforce,
  Department,
  Region,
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
  NewRegionPayload,
  NewLocationPayload,
  TrainingMaterial,
  CreateTrainingMaterialRequest,
  AuditLog,
  Incident,
  RecurringRiskReport,
  CreateIncidentPayload,
  CloseIncidentPayload,
  UpdateIncidentStatusPayload,
  UpdateIncidentDetailsPayload,
  ParkingZone,
  CreateParkingZonePayload,
  VehicleOwner,
  ParkingAssignment,
  AssignParkingZonePayload,
  LostFoundItem,
  CreateLostFoundPayload,
  Vehicle,
  CreateVehiclePayload,
  AttachOwnerToVehiclePayload,
  UpdateParkingZoneCapacityPayload,
  SetParkingZoneOpenPayload,
  Shift,
  CreateShiftPayload,
  ModifyShiftTimePayload,
  AssignShiftPayload,
  AddShiftTagPayload,
  BlacklistEntry,
  AddToBlacklistPayload,
  UpdateBlacklistPayload,
  BlacklistCheck,
  Broadcast,
  BroadcastReceipt,
  PlateCheckResponse,
  TransportProgram,
  TransportRoute,
  TransportVehicle,
  VehicleAssignment,
  RouteDetailData,
  CoordinatorAssignedRoute,
  SubmitCoordinatorDataPayload,
  TransportAlert,
  CreateAlertPayload,
  ResolveAlertPayload,
  DashboardOverview,
  TransportShift,
  CreateTransportShiftPayload,
  ShiftHandover,
  CreateShiftHandoverPayload,
  VehicleHistoryView,
  ReturnTransportData,
  SubmitReturnDataPayload,
  CreateProgramPayload,
  UpdateProgramPayload,
  CreateRoutePayload,
  CreateTransportVehiclePayload,
  AssignVehiclePayload,
  UpdateVehicleStatusPayload,
  AssignReturnVehiclePayload,
  TransportOperationsLog,
  TransportProgramStatus,
  TransportRouteStatus,
  TransportMessage,
  VehicleRequest,
  CreateVehicleRequestPayload,
  FulfillVehicleRequestPayload,
  AssignConductorPayload,
  ConductorReportPayload,
  ChatParticipant,
  ChatConversation,
  ChatMessage,
  CreateDirectChatPayload,
  CreateGroupChatPayload,
  SendChatMessagePayload,
  NewUserPayload,
  ChangePasswordPayload,
  NewVipUserPayload,
  NewOperationPayload,
  UpdateOperationPayload,
  NewZonePayload,
  Role,
  Zone,
  Operation,
  OperationReport,
  LocationHistoryEntry,
  LeadershipGroup,
} from '../../types';

import { Alert } from 'react-native';
import { sessionExpired, passwordChangeRequired } from './authSlice';
import { isPasswordChangeRefusal } from '../../utils/entryRoute';
import { askWhichOperation, REFUSAL_SHOWN_FLAG } from '../../utils/operationChoice';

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

export interface PerformanceUnit {
  id: number;
  unit_id: number;
  unit_name: string;
  total_members: number;
  active_members: number;
  total_shifts: number;
  completed_shifts: number;
  attendance_rate: number;
  incidents_handled: number;
  performance_score: number;
  period: string;
}

export interface PerformanceUnitMember {
  user_id: number;
  user_name: string;
  unit_id: number;
  attendance_rate: number;
  incidents_reported: number;
  response_time_avg: number;
  performance_score: number;
}

export interface AllUnitsPerformance {
  units: PerformanceUnit[];
  overall_score: number;
  period: string;
}

// VIP Vehicle Types
export interface VipVehicle {
  id: number;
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
  unit_id?: number;
  user_id?: number;
  unit_heads_only?: boolean;
  role_name?: string;
  operation_id?: number;
}

export interface NewBroadcastPayload {
  title: string;
  type: 'text' | 'audio' | 'emergency';
  message: string;
  unit_id?: number;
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
      : 'team_member';

  const userUnit = apiUser.units && apiUser.units.length > 0
    ? apiUser.units[0].unit
    : undefined;

  const userSubUnit = apiUser.sub_units && apiUser.sub_units.length > 0
    ? apiUser.sub_units[0].sub_unit
    : undefined;

  return {
    id: apiUser.id.toString(),
    name: apiUser.name || `${apiUser.firstname} ${apiUser.lastname}`,
    role: primaryRole as UserRole,
    roles: (apiUser.roles || []).map((r: any) =>
      r.role?.name?.toLowerCase().replace(/\s+/g, '_')
    ).filter(Boolean) as UserRole[],
    avatar: apiUser.avatar || apiUser.photo || `https://i.pravatar.cc/150?u=${apiUser.id}`,
    details: apiUser.details || apiUser.user_name,
    contact: apiUser.contact,
    photo: apiUser.photo,
    unit: userUnit,
    subUnit: userSubUnit,
    firstname: apiUser.firstname,
    lastname: apiUser.lastname,
    email: apiUser.email,
    rank: apiUser.rank,
    status: apiUser.status,
  };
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
    'User',
    'Users',
    'Operation',
    'Zone',
    'Role',
    'Notification',
    'Broadcast',
    'SystemSettings',
    'Unit',
    'SubUnit',
    'Workforce',
    'Department',
    'Region',
    'Organization',
    'WorkforceIdSlot',
    'Trainings',
    'AuditLogs',
    'ParkingZone',
    'ParkingAssignment',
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
    'TransportShift',
    'ShiftHandover',
    'ReturnTransport',
    'TransportDashboard',
    'Badge',
    'Performance',
    'LostPassRequest',
    'VipVehicle',
    'QRFIncident',
    'Chat',
    'SpecialRole',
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
      invalidatesTags: ['Users'],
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

        getUserActivityLogs: builder.query<AuditLog[], { user_id?: number; action?: string; from?: string; to?: string }>({
          query: (params) => {
            const q = new URLSearchParams();
            if (params?.user_id) q.append('user_id', params.user_id.toString());
            if (params?.action) q.append('action', params.action);
            if (params?.from) q.append('from', params.from);
            if (params?.to) q.append('to', params.to);
            return `admin/users/activity-logs?${q.toString()}`;
          },
          transformResponse: (response: { success: boolean; data: AuditLog[] }) => response.data,
          providesTags: ['AuditLogs'],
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

    getUsersByUnit: builder.query<User[], number>({
        query: (unitId) => `units/user/${unitId}`,
        transformResponse: (response: any) => {
            const apiUsers = response?.data?.users || response?.data || response || [];
            if (!Array.isArray(apiUsers)) {
                return [];
            }
            return apiUsers.map((apiUser: any): User => {
                 const primaryRole = (apiUser.roles && apiUser.roles.length > 0)
                ? apiUser.roles[0].role.name.toLowerCase().replace(/\s+/g, '_')
                : 'team_member';
                return {
                    id: apiUser.id?.toString(),
                    name: `${apiUser.firstname || ''} ${apiUser.lastname || ''}`.trim(),
                    role: primaryRole as UserRole,
                    roles: apiUser.roles?.map((r: any) => r.role?.name?.toLowerCase().replace(/\s+/g, '_')).filter(Boolean) as UserRole[] || [],
                    avatar: apiUser.photo || `https://i.pravatar.cc/150?u=${apiUser.id}`,
                    details: apiUser.user_name,
                }
            });
        },
        providesTags: (result, error, unitId) => [{ type: 'User', id: `LIST_UNIT_${unitId}` }],
    }),

    getUsersBySubUnit: builder.query<{ users: User[], total: number }, number>({
        query: (subUnitId) => `units/user/sub/${subUnitId}`,
        providesTags: (result, error, subUnitId) => [{ type: 'Users', id: `subunit-${subUnitId}` }],
        transformResponse: (response: { data: { users: any[], total: number } }): { users: User[], total: number } => {
            const userList = response.data.users || [];
            const total = response.data.total || 0;
            const transformedUsers = userList.map(user => ({
                id: user.id.toString(),
                name: `${user.firstname} ${user.lastname}`,
              avatar: user.photo || `https://i.pravatar.cc/150?u=${user.id}`,
              role: 'team_member' as UserRole,
              roles: [] as UserRole[],
                details: user.user_name,
            }));
            return { users: transformedUsers, total };
        },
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
          avatar: user.avatar || `https://i.pravatar.cc/150?u=${user.id}`,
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
            avatar: member.avatar || `https://i.pravatar.cc/150?u=${member.id}`,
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
                      avatar: conversation.last_message.sender.photo || `https://i.pravatar.cc/150?u=${conversation.last_message.sender.id}`,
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
                avatar: message.sender.photo || `https://i.pravatar.cc/150?u=${message.sender.id}`,
                roles: [],
              }
            : undefined,
          message: message.message,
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

    assignUnitsToUser: builder.mutation<{ success: boolean; message: string }, { user_id: number; units: number[] }>({
      query: (body) => ({
        url: 'units',
        method: 'PATCH',
        body,
      }),
      invalidatesTags: [{ type: 'Users', id: 'LIST' }],
    }),

    assignSubUnitsToUser: builder.mutation<{ success: boolean; message: string }, { user_id: number; units: number[] }>({
      query: (body) => ({
        url: 'units/subunits',
        method: 'PATCH',
        body,
      }),
      invalidatesTags: [{ type: 'Users', id: 'LIST' }],
    }),
    removeUserFromUnit: builder.mutation<{ success: boolean; message: string }, { userId: number; unitId: number }>({
      query: ({ userId, unitId }) => ({
        url: `units/user/${userId}/${unitId}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'Users', id: 'LIST' }],
    }),
    removeUserFromSubUnit: builder.mutation<{ success: boolean; message: string }, { userId: number; subUnitId: number }>({
      query: ({ userId, subUnitId }) => ({
        url: `units/subunit-user/${userId}/${subUnitId}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'Users', id: 'LIST' }],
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
    createBadge: builder.mutation<Badge, CreateBadgePayload>({
      query: (payload) => ({
        url: 'access_control/badges',
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: [{ type: 'Badge', id: 'LIST' }],
    }),

    // VIP PASSES ---
    createVipPass: builder.mutation<VipPass, CreateVipPassPayload>({
      query: (payload) => ({
        url: 'access_control/vip-passes',
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: [{ type: 'Badge', id: 'LIST' }],
    }),

    getVipPasses: builder.query<VipPass[], void>({
      query: () => 'access_control/vip-passes',
      transformResponse: (response: { data: VipPass[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [
              ...result.map(({ id }) => ({ type: 'Badge' as const, id })),
              { type: 'Badge', id: 'LIST' },
            ]
          : [{ type: 'Badge', id: 'LIST' }],
    }),

    updateVipPass: builder.mutation<VipPass, { id: number; payload: Partial<CreateVipPassPayload> }>({
      query: ({ id, payload }) => ({
        url: `access_control/vip-passes/${id}`,
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: [{ type: 'Badge', id: 'LIST' }],
    }),

    deleteVipPass: builder.mutation<VipPass, number>({
      query: (id) => ({
        url: `access_control/vip-passes/${id}/revoke`,
        method: 'POST',
      }),
      invalidatesTags: [{ type: 'Badge', id: 'LIST' }],
    }),

    // VIP MEMBERS (directory + check-in/check-out) ---
    createVipMember: builder.mutation<VipMember, CreateVipMemberPayload>({
      query: (payload) => ({
        url: 'access_control/vip-members',
        method: 'POST',
        body: payload,
      }),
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
      invalidatesTags: [{ type: 'Badge', id: 'LIST' }],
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
      invalidatesTags: [{ type: 'Badge', id: 'LIST' }],
    }),

    unflagVipMember: builder.mutation<VipMember, number>({
      query: (id) => ({
        url: `access_control/vip-members/${id}/unflag`,
        method: 'POST',
      }),
      invalidatesTags: [{ type: 'Badge', id: 'LIST' }],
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
      ],
    }),

    getVipVisitHistory: builder.query<VipVisit[], number>({
      query: (id) => `access_control/vip-members/${id}/visits`,
      transformResponse: (response: { data: VipVisit[] }) => response.data || [],
      providesTags: (result, error, id) => [{ type: 'Badge', id: `VISITS_${id}` }],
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

    getBadgeById: builder.query<Badge, number>({
      query: (id) => `access_control/badges/${id}`,
      providesTags: (result, error, id) => [{ type: 'Badge', id }],
    }),

    getBadgeByNumber: builder.query<Badge, string>({
      query: (badgeNumber) => `access_control/badges/badge-number/${badgeNumber}`,
      // Bare 'Badge' never matched the per-id/LIST tags the mutations below
      // invalidate — tag by this badge's own id (once known) plus LIST so
      // both a targeted change and a list-level one refetch it.
      providesTags: (result) =>
        result ? [{ type: 'Badge', id: result.id }, { type: 'Badge', id: 'LIST' }] : [{ type: 'Badge', id: 'LIST' }],
    }),

    updateBadge: builder.mutation<Badge, UpdateBadgePayload>({
      query: (payload) => ({
        url: `access_control/badges/${payload.id}`,
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Badge', id }, { type: 'Badge', id: 'LIST' }],
    }),

    revokeBadge: builder.mutation<void, number>({
      query: (id) => ({
        url: `access_control/badges/${id}/revoke`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Badge', id }, { type: 'Badge', id: 'LIST' }],
    }),

    activateBadge: builder.mutation<void, number>({
      query: (id) => ({
        url: `access_control/badges/${id}/activate`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Badge', id }, { type: 'Badge', id: 'LIST' }],
    }),

    reportLostBadge: builder.mutation<void, number>({
      query: (id) => ({
        url: `access_control/badges/${id}/report-lost`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Badge', id }, { type: 'Badge', id: 'LIST' }],
    }),

    reprintBadge: builder.mutation<void, number>({
      query: (id) => ({
        url: `access_control/badges/${id}/reprint`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Badge', id }, { type: 'Badge', id: 'LIST' }],
    }),

    markBadgePrinted: builder.mutation<void, number>({
      query: (id) => ({
        url: `access_control/badges/${id}/mark-printed`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Badge', id }, { type: 'Badge', id: 'LIST' }],
    }),

    getExpiredBadges: builder.query<Badge[], void>({
      query: () => 'access_control/badges/expired',
      transformResponse: (response: { data: Badge[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Badge' as const, id })), { type: 'Badge', id: 'LIST' }]
          : [{ type: 'Badge', id: 'LIST' }],
    }),

    getBadgeActivities: builder.query<BadgeActivity[], void>({
      query: () => 'access_control/badges/activities',
      transformResponse: (response: { data: BadgeActivity[] }) => response.data || [],
      // An activity log, not a list of badges — no per-row badge id to tag
      // by, so LIST is the whole fix: it refetches whenever any badge
      // mutation above invalidates {type:'Badge', id:'LIST'}.
      providesTags: [{ type: 'Badge', id: 'LIST' }],
    }),

    getBadgeActivitiesById: builder.query<BadgeActivity[], number>({
      query: (id) => `access_control/badges/${id}/activities`,
      transformResponse: (response: { data: BadgeActivity[] }) => response.data || [],
      providesTags: (result, error, id) => [{ type: 'Badge', id }],
    }),

    // OPERATIONS ---
    getOperations: builder.query<Operation[], void>({
      query: () => 'operations',
      transformResponse: (response: { data: any[] }) => {
        const apiOperations = response.data || [];
        return apiOperations.map(
          (op: any): Operation => ({
            id: op.id.toString(),
            title: op.title || op.name,
            event_date_raw: op.event_date,
            date: op.date || new Date(op.event_date).toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            }),
            time: op.time || new Date(op.event_date).toLocaleTimeString('en-US', {
              hour: '2-digit',
              minute: '2-digit',
            }),
            location: op.location || op.venue,
            gideon: op.gideon_id
              ? (op.gideon ? `${op.gideon.firstname} ${op.gideon.lastname}` : `Gideon #${op.gideon_id}`)
              : 'Not Assigned',
            gideon_id: op.gideon_id || null,
            status:
              op.status === 'pending' ? 'Standby' :
              op.status === 'completed' ? 'Completed' :
              op.status === 'archived' ? 'Archived' :
              op.status === 'cancelled' ? 'Cancelled' : 'Active',
            status_raw: op.status,
            personnel: op.gideon_id ? 1 : 0,
            incidents: op.incidentCount || 0,
            checkins: op.checkinCount || 0,
            event_summary: op.event_summary || null,
            created_at: op.created_at,
          })
        );
      },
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
            date: op.date || new Date(op.event_date).toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            }),
            time: op.time || new Date(op.event_date).toLocaleTimeString('en-US', {
              hour: '2-digit',
              minute: '2-digit',
            }),
            location: op.location || op.venue,
            gideon: op.gideon_id
              ? (op.gideon ? `${op.gideon.firstname} ${op.gideon.lastname}` : `Gideon #${op.gideon_id}`)
              : 'Not Assigned',
            gideon_id: op.gideon_id || null,
            status:
              op.status === 'pending' ? 'Standby' :
              op.status === 'completed' ? 'Completed' :
              op.status === 'archived' ? 'Archived' :
              op.status === 'cancelled' ? 'Cancelled' : 'Active',
            status_raw: op.status,
            personnel: op.gideon_id ? 1 : 0,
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
            event_date_raw: op.event_date,
            date: op.date || new Date(op.event_date).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }),
            time: op.time || new Date(op.event_date).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
            location: op.location || op.venue,
            gideon: op.gideon_id ? (op.gideon ? `${op.gideon.firstname} ${op.gideon.lastname}` : `Gideon #${op.gideon_id}`) : 'Not Assigned',
            gideon_id: op.gideon_id || null,
            status:
              op.status === 'pending' ? 'Standby' :
              op.status === 'completed' ? 'Completed' :
              op.status === 'archived' ? 'Archived' :
              op.status === 'cancelled' ? 'Cancelled' : 'Active',
            status_raw: op.status,
            personnel: op.gideon_id ? 1 : 0,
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

    updateZoneRestriction: builder.mutation<Zone, { id: number; restrict: boolean }>({
      query: ({ id, ...body }) => ({
        url: `operations/zone/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Zone', id }, { type: 'Zone', id: 'LIST' }],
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

    // units and sub units
    getUnits: builder.query<Unit[], void>({
      query: () => 'units',
      transformResponse: (response: { data: Unit[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Unit' as const, id })), { type: 'Unit', id: 'LIST' }]
          : [{ type: 'Unit', id: 'LIST' }],
    }),
    assignUnitHead: builder.mutation<{ unit: Unit; unit_head?: User }, { unit_id: number; user_id: number }>({
      query: (payload) => ({
        url: 'units/assign-head',
        method: 'POST',
        body: payload,
      }),
      transformResponse: (response: { data: { unit: Unit; unit_head?: User } }) => response.data,
      invalidatesTags: (result) => [
        { type: 'Unit', id: result?.unit.id },
        { type: 'Unit', id: 'LIST' },
        { type: 'Users', id: 'LIST' },
      ],
    }),
    removeUnitHead: builder.mutation<Unit, number>({
      query: (unitId) => ({
        url: `units/remove-head/${unitId}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, unitId) => [
        { type: 'Unit', id: unitId },
        { type: 'Unit', id: 'LIST' },
        { type: 'Users', id: 'LIST' },
      ],
    }),

    // --- SUB-UNITS ---
    getSubUnits: builder.query<SubUnit[], void>({
      query: () => 'units/subunits',
      transformResponse: (response: { data: SubUnit[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'SubUnit' as const, id })), { type: 'SubUnit', id: 'LIST' }]
          : [{ type: 'SubUnit', id: 'LIST' }],
    }),
    createSubUnit: builder.mutation<SubUnit, NewSubUnitPayload>({
      query: (newSubUnit) => ({
        url: 'units/subunits',
        method: 'POST',
        body: newSubUnit,
      }),
      invalidatesTags: [{ type: 'SubUnit', id: 'LIST' }],
    }),
    updateSubUnit: builder.mutation<SubUnit, UpdateSubUnitPayload>({
      query: ({ id, ...body }) => ({
        url: `units/subunits/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'SubUnit', id }],
    }),
    deleteSubUnit: builder.mutation<{ success: boolean; id: number }, number>({
      query: (id) => ({
        url: `units/subunits/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'SubUnit', id }],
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
      invalidatesTags: [{ type: 'Workforce', id: 'LIST' }, 'WorkforceIdSlot'],
    }),
    updateWorkforce: builder.mutation<Workforce, UpdateWorkforcePayload>({
      query: ({ id, ...body }) => ({
        url: `workforce/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Workforce', id }, { type: 'Workforce', id: 'LIST' }],
    }),
    deleteWorkforce: builder.mutation<{ success: boolean; id: number }, number>({
      query: (id) => ({
        url: `workforce/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Workforce', id }, { type: 'Workforce', id: 'LIST' }],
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
      invalidatesTags: ['Workforce', 'WorkforceIdSlot'],
    }),

    // --- NOTIFICATIONS & BROADCASTS ---
    getNotifications: builder.query<Notification[], void>({
      query: () => 'notifications',
      transformResponse: (response: { data: Notification[] }) => response.data || [],
      providesTags: ['Notification'],
    }),
    // Real server-side notifications feed (pkg/notifications) — separate from
    // the legacy broadcast-derived `getNotifications` above, which predates
    // the notifications module and only ever showed broadcasts.
    getAppNotifications: builder.query<AppNotification[], { unread?: boolean } | void>({
      query: (params) => `notifications${params?.unread ? '?unread=true' : ''}`,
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
    markAllAppNotificationsRead: builder.mutation<any, void>({
      query: () => ({
        url: 'notifications/read-all',
        method: 'PATCH',
      }),
      invalidatesTags: [{ type: 'Notification', id: 'LIST' }],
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
          
          // Extract unit info from preloaded Units array
          const userUnit = apiUser.units && apiUser.units.length > 0 
            ? apiUser.units[0].unit 
            : null;
          
          // Extract subunit info from preloaded SubUnits array
          const userSubUnit = apiUser.sub_units && apiUser.sub_units.length > 0
            ? apiUser.sub_units[0].sub_unit
            : null;
          
          const primaryRole = (apiUser.roles && apiUser.roles.length > 0)
            ? apiUser.roles[0].role?.name?.toLowerCase().replace(/\s+/g, '_')
            : 'team_member';

          return {
            id: apiUser.id.toString(),
            name: fullName,
            firstname: apiUser.firstname,
            lastname: apiUser.lastname,
            role: primaryRole as UserRole,
            roles: (apiUser.roles || []).map((r: any) => r.role?.name?.toLowerCase().replace(/\s+/g, '_')).filter(Boolean) as UserRole[],
            avatar: apiUser.photo || `https://i.pravatar.cc/150?u=${apiUser.id}`,
            details: apiUser.user_name,
            unit: userUnit ? {
              id: userUnit.id,
              name: userUnit.name,
              description: userUnit.description || '',
              created_at: userUnit.created_at || new Date().toISOString(),
              updated_at: userUnit.updated_at || new Date().toISOString(),
              created_by: userUnit.created_by || 0,
              user_count: userUnit.user_count || 0,
            } : undefined,
            subUnit: userSubUnit ? {
              id: userSubUnit.id,
              name: userSubUnit.name,
              description: userSubUnit.description || '',
              unit_id: userSubUnit.unit_id || 0,
              unit: userUnit ? {
                id: userUnit.id,
                name: userUnit.name,
                description: userUnit.description || '',
                created_at: userUnit.created_at || new Date().toISOString(),
                updated_at: userUnit.updated_at || new Date().toISOString(),
                created_by: userUnit.created_by || 0,
                user_count: userUnit.user_count || 0,
              } : {
                id: 0,
                name: '',
                description: '',
                created_at: '',
                updated_at: '',
                created_by: 0,
                user_count: 0,
              },
              created_at: userSubUnit.created_at || new Date().toISOString(),
              updated_at: userSubUnit.updated_at || new Date().toISOString(),
              created_by: userSubUnit.created_by || 0,
              user_count: userSubUnit.user_count || 0,
            } : undefined,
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
    getAllAuditLogs: builder.query<{ audits: AuditLog[]; total: number }, { page?: number; limit?: number; action?: string } | void>({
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
      transformResponse: (response: { success: boolean; data: { audits: AuditLog[]; total: number } }) => response.data,
    }),

    // --- Traffic Control Endpoints (Updated) ---
    createParkingZone: builder.mutation<ParkingZone, CreateParkingZonePayload>({
      query: (body) => ({
        url: 'traffic_control/parking_zones', // Corrected endpoint
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'ParkingZone', id: 'LIST' }],
    }),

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
      invalidatesTags: [{ type: 'ParkingAssignment', id: 'LIST' }],
    }),

    updateParkingAssignment: builder.mutation<ParkingAssignment, number>({
      query: (assignmentId) => ({
        url: `traffic_control/assignments/${assignmentId}`,
        method: 'PUT',
      }),
      invalidatesTags: (result, error, assignmentId) => [
        { type: 'ParkingAssignment', id: assignmentId },
        { type: 'ParkingAssignment', id: 'LIST' }
      ],
    }),

    // --- NEW Traffic Control Endpoints ---
    registerVehicle: builder.mutation<Vehicle, CreateVehiclePayload>({
        query: (body) => ({
            url: 'traffic_control/vehicles',
            method: 'POST',
            body,
        }),
        invalidatesTags: [{ type: 'Vehicle', id: 'LIST' }],
    }),
    
    getVehicles: builder.query<Vehicle[], void>({
        query: () => 'traffic_control/vehicles',
        transformResponse: (response: { data: Vehicle[] }) => response.data || [],
        providesTags: (result) =>
            result
            ? [...result.map(({ id }) => ({ type: 'Vehicle' as const, id })), { type: 'Vehicle', id: 'LIST' }]
            : [{ type: 'Vehicle', id: 'LIST' }],
    }),

    attachOwnerToVehicle: builder.mutation<Vehicle, { vehicleId: number; payload: AttachOwnerToVehiclePayload }>({
        query: ({ vehicleId, payload }) => ({
            url: `traffic_control/vehicles/${vehicleId}/owner`,
            method: 'PATCH',
            body: payload,
        }),
        invalidatesTags: (result, error, { vehicleId }) => [{ type: 'Vehicle', id: vehicleId }],
    }),

    updateVehicleStatus: builder.mutation<Vehicle, { vehicleId: number; status: 'pending' | 'cleared' | 'blocked' }>({
        query: ({ vehicleId, status }) => ({
            url: `traffic_control/vehicles/${vehicleId}/status`,
            method: 'PATCH',
            body: { status },
        }),
        invalidatesTags: (result, error, { vehicleId }) => [{ type: 'Vehicle', id: vehicleId }, { type: 'Vehicle', id: 'LIST' }],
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

    // Escalate incident to admin (for Gideon)
    escalateIncidentToAdmin: builder.mutation<Incident, number>({
        query: (incidentId) => ({
            url: `incident/${incidentId}/escalate-admin`,
            method: 'POST',
        }),
        transformResponse: (response: { data: Incident }) => response.data,
        invalidatesTags: [{ type: 'Incident', id: 'LIST' }],
    }),

    // Escalate incident to the shared QRF queue (Unit Head only)
    escalateIncidentToQRF: builder.mutation<Incident, number>({
        query: (incidentId) => ({
            url: `incident/${incidentId}/escalate-qrf`,
            method: 'POST',
        }),
        transformResponse: (response: { data: Incident }) => response.data,
        invalidatesTags: [{ type: 'Incident', id: 'LIST' }, { type: 'Incident', id: 'QRF_QUEUE' }],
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
        invalidatesTags: [{ type: 'Incident', id: 'LIST' }, { type: 'Incident', id: 'ROLE_QUEUE' }],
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

    updateIncidentDetails: builder.mutation<Incident, { id: number; payload: UpdateIncidentDetailsPayload }>({
      query: ({ id, payload }) => ({
        url: `incident/details/${id}`, // Corrected endpoint
        method: 'PUT',
        body: payload,
      }),
      transformResponse: (response: { data: Incident }) => response.data,
      // Details can include suspect/vehicle/location fields that feed the
      // risk-patterns computation, so this one (unlike status updates) needs
      // to invalidate that aggregate too.
      invalidatesTags: (result, error, { id }) => [{ type: 'Incident', id: id }, { type: 'Incident', id: 'LIST' }, { type: 'Incident', id: 'RISK_PATTERNS' }],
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
      invalidatesTags: [{ type: 'QRFIncident', id: 'LIST' }, { type: 'Incident', id: 'QRF_QUEUE' }, { type: 'Incident', id: 'ROLE_QUEUE' }],
    }),

    markEnRoute: builder.mutation<Incident, number>({
      query: (incidentId) => ({
        url: `qrf/incident/${incidentId}/enroute`,
        method: 'POST',
      }),
      transformResponse: (response: { data: Incident }) => response.data,
      invalidatesTags: [{ type: 'QRFIncident', id: 'LIST' }],
    }),

    markOnScene: builder.mutation<Incident, number>({
      query: (incidentId) => ({
        url: `qrf/incident/${incidentId}/onscene`,
        method: 'POST',
      }),
      transformResponse: (response: { data: Incident }) => response.data,
      invalidatesTags: [{ type: 'QRFIncident', id: 'LIST' }],
    }),

    closeIncident: builder.mutation<Incident, { id: number; payload: CloseIncidentPayload }>({
      query: ({ id, payload }) => ({
        url: `qrf/incident/${id}/close`,
        method: 'POST',
        body: payload,
      }),
      transformResponse: (response: { data: Incident }) => response.data,
      invalidatesTags: [{ type: 'QRFIncident', id: 'LIST' }],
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
    getLostFoundItems: builder.query<{ items: LostFoundItem[]; total: number }, { page?: number; limit?: number } | void>({
      query: (params) => {
        const qs = new URLSearchParams();
        if (params?.page) qs.set('page', String(params.page));
        if (params?.limit) qs.set('limit', String(params.limit));
        const query = qs.toString();
        return `lost_and_found${query ? `?${query}` : ''}`;
      },
      transformResponse: (response: { data: LostFoundItem[]; metadata?: { total?: number } }) => ({
        items: response.data || [],
        total: response.metadata?.total ?? (response.data || []).length,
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
    createShift: builder.mutation<Shift, CreateShiftPayload>({
        query: (body) => ({
            url: 'shifts',
            method: 'POST',
            body,
        }),
        invalidatesTags: [{ type: 'Shift', id: 'LIST' }],
    }),
    
    modifyShiftTime: builder.mutation<Shift, { shiftId: number; payload: ModifyShiftTimePayload }>({
        query: ({ shiftId, payload }) => ({
            url: `shifts/${shiftId}`,
            method: 'PUT',
            body: payload,
        }),
        invalidatesTags: (result, error, { shiftId }) => [{ type: 'Shift', id: shiftId }],
    }),

    assignShift: builder.mutation<Shift, { shiftId: number; payload: AssignShiftPayload }>({
        query: ({ shiftId, payload }) => ({
            url: `shifts/${shiftId}/assign`,
            method: 'PATCH',
            body: payload,
        }),
        invalidatesTags: (result, error, { shiftId }) => [{ type: 'Shift', id: shiftId }],
    }),

    addShiftTag: builder.mutation<Shift, { shiftId: number; payload: AddShiftTagPayload }>({
        query: ({ shiftId, payload }) => ({
            url: `shifts/${shiftId}/tag`,
            method: 'PATCH',
            body: payload,
        }),
        invalidatesTags: (result, error, { shiftId }) => [{ type: 'Shift', id: shiftId }],
    }),

    batchCreateShifts: builder.mutation<Shift[], { personnel_ids: number[]; start_time: string; end_time: string; special_duty_tag?: string }>({
        query: (body) => ({
            url: 'shifts/batch',
            method: 'POST',
            body,
        }),
        invalidatesTags: [{ type: 'Shift', id: 'LIST' }],
    }),

    deleteShift: builder.mutation<{ success: boolean }, number>({
        query: (id) => ({
            url: `shifts/${id}`,
            method: 'DELETE',
        }),
        invalidatesTags: [{ type: 'Shift', id: 'LIST' }],
    }),

    completeShift: builder.mutation<Shift, number>({
        query: (id) => ({
            url: `shifts/${id}/complete`,
            method: 'PATCH',
        }),
        invalidatesTags: (result, error, id) => [{ type: 'Shift', id }],
    }),

    batchDeleteShifts: builder.mutation<{ success: boolean }, number[]>({
        query: (ids) => ({
            url: 'shifts/batch',
            method: 'DELETE',
            body: { ids },
        }),
        invalidatesTags: [{ type: 'Shift', id: 'LIST' }],
    }),

    batchCompleteShifts: builder.mutation<{ success: boolean }, number[]>({
        query: (ids) => ({
            url: 'shifts/batch/complete',
            method: 'PATCH',
            body: { ids },
        }),
        invalidatesTags: [{ type: 'Shift', id: 'LIST' }],
    }),

    startShift: builder.mutation<Shift, number>({
        query: (id) => ({
            url: `shifts/${id}/start`,
            method: 'PATCH',
        }),
        invalidatesTags: (result, error, id) => [{ type: 'Shift', id }, { type: 'Shift', id: 'LIST' }],
    }),

    endShift: builder.mutation<Shift, number>({
        query: (id) => ({
            url: `shifts/${id}/end`,
            method: 'PATCH',
        }),
        invalidatesTags: (result, error, id) => [{ type: 'Shift', id }, { type: 'Shift', id: 'LIST' }],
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

    // AI Chat endpoint
    queryAI: builder.mutation<{ success: boolean; data: { question: string; answer: string; data_fetched?: any } }, { query: string }>({
        query: (body) => ({
            url: 'ai/query',
            method: 'POST',
            body,
        }),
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
            event_date_raw: op.event_date,
            date: op.date || new Date(op.event_date).toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            }),
            time: op.time || new Date(op.event_date).toLocaleTimeString('en-US', {
              hour: '2-digit',
              minute: '2-digit',
            }),
            location: op.location || op.venue,
            gideon: op.gideon_id
              ? (op.gideon ? `${op.gideon.firstname} ${op.gideon.lastname}` : `Gideon #${op.gideon_id}`)
              : 'Not Assigned',
            gideon_id: op.gideon_id || null,
            status:
              op.status === 'pending' ? 'Standby' :
              op.status === 'completed' ? 'Completed' :
              op.status === 'archived' ? 'Archived' :
              op.status === 'cancelled' ? 'Cancelled' : 'Active',
            status_raw: op.status,
            personnel: op.gideon_id ? 1 : 0,
            incidents: op.incidentCount || 0,
            checkins: op.checkinCount || 0,
            event_summary: op.event_summary || null,
            created_at: op.created_at,
          })
        );
      },
    }),

    getEligibleCoordinators: builder.query<User[], number>({
      query: (operationId) => `transport/operations/${operationId}/eligible-coordinators`,
      transformResponse: (response: { data: User[] }) => response.data || [],
    }),

    getEligibleConductors: builder.query<User[], number>({
      query: (operationId) => `transport/operations/${operationId}/eligible-conductors`,
      transformResponse: (response: { data: User[] }) => response.data || [],
    }),

    updateTransportProgram: builder.mutation<TransportProgram, { id: number; payload: UpdateProgramPayload }>({
      query: ({ id, payload }) => ({
        url: `transport/programs/${id}`,
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'TransportProgram', id }],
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

    deleteTransportProgram: builder.mutation<void, number>({
      query: (id) => ({
        url: `transport/programs/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'TransportProgram', id: 'LIST' }],
    }),

    // Routes
    getTransportRoutes: builder.query<TransportRoute[], { page?: number; limit?: number }>({
      query: (params) => ({
        url: 'transport/routes',
        params,
      }),
      transformResponse: (response: { data: TransportRoute[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'TransportRoute' as const, id })), { type: 'TransportRoute', id: 'LIST' }]
          : [{ type: 'TransportRoute', id: 'LIST' }],
    }),

    getTransportRoutesByProgram: builder.query<TransportRoute[], number>({
      query: (programId) => `transport/programs/${programId}/routes`,
      transformResponse: (response: { data: TransportRoute[] }) => response.data || [],
      providesTags: (result, error, programId) => [{ type: 'TransportRoute', id: `PROGRAM_${programId}` }],
    }),

    getTransportRouteById: builder.query<RouteDetailData, number>({
      query: (id) => `transport/routes/${id}`,
      transformResponse: (response: { data: RouteDetailData }) => response.data,
      providesTags: (result, error, id) => [{ type: 'TransportRoute', id }],
    }),

    createTransportRoute: builder.mutation<TransportRoute, CreateRoutePayload>({
      query: (body) => ({
        url: 'transport/routes',
        method: 'POST',
        body,
      }),
      invalidatesTags: (result, error, body) => [
        { type: 'TransportRoute', id: 'LIST' },
        { type: 'TransportRoute', id: `PROGRAM_${body.program_id}` },
      ],
    }),

    updateTransportRoute: builder.mutation<TransportRoute, { id: number; payload: Partial<TransportRoute> }>({
      query: ({ id, payload }) => ({
        url: `transport/routes/${id}`,
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'TransportRoute', id }],
    }),

    updateTransportRouteStatus: builder.mutation<TransportRoute, { id: number; status: TransportRouteStatus }>({
      query: ({ id, status }) => ({
        url: `transport/routes/${id}/status`,
        method: 'PUT',
        body: { status },
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'TransportRoute', id }],
    }),

    pauseTransportRoute: builder.mutation<void, { id: number; reason: string }>({
      query: ({ id, reason }) => ({
        url: `transport/routes/${id}/pause`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'TransportRoute', id }],
    }),

    resumeTransportRoute: builder.mutation<void, number>({
      query: (id) => ({
        url: `transport/routes/${id}/resume`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'TransportRoute', id }],
    }),

    deleteTransportRoute: builder.mutation<void, number>({
      query: (id) => ({
        url: `transport/routes/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, id) => [
        { type: 'TransportRoute', id: 'LIST' },
        { type: 'TransportDashboard' },
      ],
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
      ],
    }),

    removeCoordinator: builder.mutation<void, number>({
      query: (routeId) => ({
        url: `transport/routes/${routeId}/coordinators`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, routeId) => [{ type: 'TransportRoute', id: routeId }],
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

    createTransportVehicle: builder.mutation<TransportVehicle, CreateTransportVehiclePayload>({
      query: (body) => ({
        url: 'transport/fleet/vehicles',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'TransportVehicle', id: 'LIST' }],
    }),

    updateTransportVehicle: builder.mutation<TransportVehicle, { id: number; payload: Partial<CreateTransportVehiclePayload> }>({
      query: ({ id, payload }) => ({
        url: `transport/fleet/vehicles/${id}`,
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'TransportVehicle', id }],
    }),

    deleteTransportVehicle: builder.mutation<void, number>({
      query: (id) => ({
        url: `transport/fleet/vehicles/${id}`,
        method: 'DELETE',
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

    updateVehicleAssignmentStatus: builder.mutation<VehicleAssignment, { assignmentId: number; payload: UpdateVehicleStatusPayload }>({
      query: ({ assignmentId, payload }) => ({
        url: `transport/vehicle-assignments/${assignmentId}/status`,
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: (result, error, { assignmentId }) => [
        { type: 'VehicleAssignment', id: assignmentId },
        'TransportDashboard',
      ],
    }),

    removeVehicleAssignment: builder.mutation<void, number>({
      query: (assignmentId) => ({
        url: `transport/vehicle-assignments/${assignmentId}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'VehicleAssignment', id: 'LIST' }],
    }),

    // Alerts
    getTransportAlerts: builder.query<TransportAlert[], { programId: number; isResolved?: boolean; severity?: string; page?: number; limit?: number }>({
      query: ({ programId, ...params }) => ({
        url: `transport/alerts/program/${programId}`,
        params,
      }),
      transformResponse: (response: { data: TransportAlert[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'TransportAlert' as const, id })), { type: 'TransportAlert', id: 'LIST' }]
          : [{ type: 'TransportAlert', id: 'LIST' }],
    }),

    getTransportAlertById: builder.query<TransportAlert, number>({
      query: (id) => `transport/alerts/${id}`,
      transformResponse: (response: { data: TransportAlert }) => response.data,
      providesTags: (result, error, id) => [{ type: 'TransportAlert', id }],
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

    getActiveAlertCount: builder.query<number, number>({
      query: (programId) => `transport/alerts/program/${programId}/active-count`,
      transformResponse: (response: { data: number }) => response.data,
      // Matches the {type,id:'LIST'} tag every TransportAlert mutation
      // invalidates — the previous bare tag never matched, so this count
      // never updated after an alert was created or resolved.
      providesTags: [{ type: 'TransportAlert', id: 'LIST' }],
    }),

    // Shifts
    getTransportShifts: builder.query<TransportShift[], void>({
      query: () => 'transport/shifts',
      transformResponse: (response: { data: TransportShift[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'TransportShift' as const, id })), { type: 'TransportShift', id: 'LIST' }]
          : [{ type: 'TransportShift', id: 'LIST' }],
    }),

    getTransportShiftsByProgram: builder.query<TransportShift[], number>({
      query: (programId) => `transport/shifts/program/${programId}`,
      transformResponse: (response: { data: TransportShift[] }) => response.data || [],
      providesTags: (result, error, programId) => [{ type: 'TransportShift', id: `PROGRAM_${programId}` }],
    }),

    getMyTransportShifts: builder.query<TransportShift[], void>({
      query: () => 'transport/shifts/my-shifts',
      transformResponse: (response: { data: TransportShift[] }) => response.data || [],
      // Object-form per-row + {type,id:'LIST'} tags, matching create/update/
      // checkInOut/delete below — the previous bare 'TransportShift' tag
      // matched none of them, so a user's own-shifts view never refreshed
      // after a check-in/out or edit.
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'TransportShift' as const, id })), { type: 'TransportShift', id: 'LIST' }]
          : [{ type: 'TransportShift', id: 'LIST' }],
    }),

    createTransportShift: builder.mutation<TransportShift, CreateTransportShiftPayload>({
      query: (body) => ({
        url: 'transport/shifts',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'TransportShift', id: 'LIST' }],
    }),

    updateTransportShift: builder.mutation<TransportShift, { id: number; payload: Partial<CreateTransportShiftPayload> }>({
      query: ({ id, payload }) => ({
        url: `transport/shifts/${id}`,
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'TransportShift', id }],
    }),

    checkInOutShift: builder.mutation<TransportShift, { shiftId: number; action: 'check_in' | 'check_out' }>({
      query: ({ shiftId, action }) => ({
        url: `transport/shifts/${shiftId}/checkin`,
        method: 'POST',
        body: { action },
      }),
      invalidatesTags: (result, error, { shiftId }) => [{ type: 'TransportShift', id: shiftId }],
    }),

    deleteTransportShift: builder.mutation<void, number>({
      query: (id) => ({
        url: `transport/shifts/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'TransportShift', id: 'LIST' }],
    }),

    // Shift Handovers
    createShiftHandover: builder.mutation<ShiftHandover, { shiftId: number; payload: CreateShiftHandoverPayload }>({
      query: ({ shiftId, payload }) => ({
        url: `transport/shifts/${shiftId}/handover`,
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: [{ type: 'ShiftHandover', id: 'LIST' }],
    }),

    getShiftHandoversByProgram: builder.query<ShiftHandover[], number>({
      query: (programId) => `transport/shift-handovers/program/${programId}`,
      transformResponse: (response: { data: ShiftHandover[] }) => response.data || [],
      providesTags: [{ type: 'ShiftHandover', id: 'LIST' }],
    }),

    getMyIncomingHandovers: builder.query<ShiftHandover[], { pending?: boolean } | void>({
      query: (args) => `transport/shift-handovers/my-incoming${args?.pending ? '?pending=true' : ''}`,
      transformResponse: (response: { data: ShiftHandover[] }) => response.data || [],
      providesTags: [{ type: 'ShiftHandover', id: 'LIST' }],
    }),

    acknowledgeShiftHandover: builder.mutation<void, number>({
      query: (id) => ({
        url: `transport/shift-handovers/${id}/acknowledge`,
        method: 'POST',
      }),
      invalidatesTags: [{ type: 'ShiftHandover', id: 'LIST' }],
    }),

    // Return Transport
    getReturnTransportStatus: builder.query<ReturnTransportData, number>({
      query: (routeId) => `transport/return/routes/${routeId}`,
      transformResponse: (response: { data: ReturnTransportData }) => response.data,
      providesTags: (result, error, routeId) => [{ type: 'ReturnTransport', id: routeId }],
    }),

    submitReturnData: builder.mutation<ReturnTransportData, { routeId: number; payload: SubmitReturnDataPayload }>({
      query: ({ routeId, payload }) => ({
        url: `transport/return/routes/${routeId}/data`,
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: (result, error, { routeId }) => [{ type: 'ReturnTransport', id: routeId }],
    }),

    assignReturnVehicle: builder.mutation<void, AssignReturnVehiclePayload>({
      query: (body) => ({
        url: 'transport/return/assign-vehicle',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['ReturnTransport', 'VehicleAssignment'],
    }),

    updateReturnVehicleStatus: builder.mutation<void, { assignmentId: number; status: string }>({
      query: ({ assignmentId, status }) => ({
        url: `transport/return/assignments/${assignmentId}/status`,
        method: 'PUT',
        body: { status },
      }),
      invalidatesTags: ['ReturnTransport', 'VehicleAssignment'],
    }),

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
        'TransportDashboard',
      ],
    }),

    // Conductor Workflow
    assignConductor: builder.mutation<void, { assignmentId: number; payload: AssignConductorPayload }>({
      query: ({ assignmentId, payload }) => ({
        url: `transport/vehicle-assignments/${assignmentId}/conductor`,
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: (result, error, { assignmentId }) => [
        { type: 'VehicleAssignment', id: assignmentId },
        { type: 'VehicleAssignment', id: 'LIST' },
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
        'TransportDashboard',
      ],
    }),

    getMyConductorAssignments: builder.query<VehicleAssignment[], void>({
      query: () => 'transport/conductor/my-assignments',
      transformResponse: (response: { data: VehicleAssignment[] }) => response.data || [],
      providesTags: [{ type: 'VehicleAssignment', id: 'MY_CONDUCTOR' }],
    }),

    // Performance Endpoints
    getMemberPerformance: builder.query<PerformanceMember, number>({
      query: (memberId) => `performance/members/${memberId}`,
      providesTags: (result, error, id) => [{ type: 'Performance', id }],
    }),

    getUnitPerformance: builder.query<PerformanceUnit, number>({
      query: (unitId) => `performance/units/${unitId}`,
      providesTags: (result, error, id) => [{ type: 'Performance', id }],
    }),

    getUnitMemberPerformance: builder.query<PerformanceUnitMember, { unitId: number; memberId: number }>({
      query: ({ unitId, memberId }) => `performance/units/${unitId}/members/${memberId}`,
      providesTags: (result, error, { unitId, memberId }) => [{ type: 'Performance', id: `UNIT_${unitId}_MEMBER_${memberId}` }],
    }),

    getAllUnitsPerformance: builder.query<AllUnitsPerformance, void>({
      query: () => 'performance/all-units',
      transformResponse: (response: { data: any[] }): AllUnitsPerformance => {
        const reports = response.data || [];
        const transformedUnits: PerformanceUnit[] = reports.map((report: any): PerformanceUnit => ({
          id: report.unit_id,
          unit_id: report.unit_id,
          unit_name: report.unit_name,
          total_members: report.member_count,
          active_members: report.member_count,
          // shifts_worked is now real check-ins (backend fix); shifts_missed
          // is assigned-but-never-checked-in — summing both gives the true
          // total assigned, so completion is a real fraction instead of the
          // same number divided by itself (which was always ~100%).
          total_shifts: report.members?.reduce((sum: number, m: any) => sum + (m.shifts_worked || 0) + (m.shifts_missed || 0), 0) || 0,
          completed_shifts: report.members?.reduce((sum: number, m: any) => sum + (m.shifts_worked || 0), 0) || 0,
          attendance_rate: report.summary?.average_attendance_rate || 0,
          incidents_handled: report.summary?.total_incidents_reported || 0,
          performance_score: report.average_performance_score || 0,
          period: 'Last 30 Days'
        }));

        const overallScore = transformedUnits.length > 0 
          ? transformedUnits.reduce((sum, u) => sum + u.performance_score, 0) / transformedUnits.length 
          : 0;

        return {
          units: transformedUnits,
          overall_score: overallScore,
          period: 'Last 30 Days'
        };
      },
      providesTags: [{ type: 'Performance', id: 'ALL_UNITS' }],
    }),

    // Lost Pass Request Endpoints
    createLostPassRequest: builder.mutation<LostPassRequest, CreateLostPassRequestPayload>({
      query: (payload) => ({
        url: 'lost-pass-request',
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: [{ type: 'LostPassRequest', id: 'LIST' }],
    }),

    getLostPassRequests: builder.query<LostPassRequest[], { status?: string; pass_type?: string; pass_number?: string; page?: number; limit?: number }>({
      query: (params) => ({
        url: 'lost-pass-request',
        params,
      }),
      transformResponse: (response: { success: boolean; data: LostPassRequest[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'LostPassRequest' as const, id })), { type: 'LostPassRequest', id: 'LIST' }]
          : [{ type: 'LostPassRequest', id: 'LIST' }],
    }),

    getMyLostPassRequests: builder.query<LostPassRequest[], void>({
      query: () => 'lost-pass-request/my-requests',
      transformResponse: (response: { success: boolean; data: LostPassRequest[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'LostPassRequest' as const, id })), { type: 'LostPassRequest', id: 'MY_LIST' }]
          : [{ type: 'LostPassRequest', id: 'MY_LIST' }],
    }),

    getLostPassRequestById: builder.query<LostPassRequest, number>({
      query: (id) => `lost-pass-request/${id}`,
      providesTags: (result, error, id) => [{ type: 'LostPassRequest', id }],
    }),

    approveLostPassRequest: builder.mutation<LostPassRequest, { id: number; payload?: ApproveLostPassRequestPayload }>({
      query: ({ id, payload }) => ({
        url: `lost-pass-request/${id}/approve`,
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: [{ type: 'LostPassRequest', id: 'LIST' }, { type: 'LostPassRequest', id: 'MY_LIST' }],
    }),

    rejectLostPassRequest: builder.mutation<LostPassRequest, { id: number; payload: RejectLostPassRequestPayload }>({
      query: ({ id, payload }) => ({
        url: `lost-pass-request/${id}/reject`,
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: [{ type: 'LostPassRequest', id: 'LIST' }, { type: 'LostPassRequest', id: 'MY_LIST' }],
    }),

    resolveLostPassRequest: builder.mutation<LostPassRequest, { id: number; payload: ResolveLostPassRequestPayload }>({
      query: ({ id, payload }) => ({
        url: `lost-pass-request/${id}/resolve`,
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: [{ type: 'LostPassRequest', id: 'LIST' }, { type: 'LostPassRequest', id: 'MY_LIST' }],
    }),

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

    getVipVehicleByPlate: builder.query<VipVehicle, string>({
      query: (plateNumber) => `access_control/vip-vehicles/plate/${plateNumber}`,
      transformResponse: (response: { data: VipVehicle }) => response.data,
      // Bare tag never matched the object-shape {type,id}/{type,id:'LIST'}
      // tags every VipVehicle mutation invalidates — tag by this vehicle's
      // own id plus LIST.
      providesTags: (result) =>
        result ? [{ type: 'VipVehicle', id: result.id }, { type: 'VipVehicle', id: 'LIST' }] : [{ type: 'VipVehicle', id: 'LIST' }],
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
      invalidatesTags: [{ type: 'VipVehicle', id: 'LIST' }],
    }),

    updateVipVehicle: builder.mutation<VipVehicle, UpdateVipVehiclePayload>({
      query: ({ id, ...payload }) => ({
        url: `access_control/vip-vehicles/${id}`,
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'VipVehicle', id }, { type: 'VipVehicle', id: 'LIST' }],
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

    getVipVehiclesOnPremises: builder.query<VipVehicle[], void>({
      query: () => 'access_control/vip-vehicles/on-premises',
      transformResponse: (response: { data: VipVehicle[] }) => response.data || [],
      providesTags: [{ type: 'VipVehicle', id: 'ON_PREMISES' }],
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
  useGetUserActivityLogsQuery,
  useGetUsersQuery,
  useSearchUsersQuery,
  useGetUsersByUnitQuery,
  useGetUsersBySubUnitQuery,
  useGetChatUsersQuery,
  useGetChatConversationsQuery,
  useCreateDirectChatMutation,
  useCreateGroupChatMutation,
  useGetChatMessagesQuery,
  useSendChatMessageMutation,
  useMarkChatConversationReadMutation,
  useCreateUserMutation,
  useUpdateUserMutation,
  useDeleteUserMutation,
  useResetUserPasswordMutation,
  useUpdateOperationMutation,
  useDeleteOperationMutation,
  useUpdateZoneMutation,
  useDeleteZoneMutation,
  useAssignUnitsToUserMutation,
  useAssignSubUnitsToUserMutation,
  useRemoveUserFromUnitMutation,
  useRemoveUserFromSubUnitMutation,
  useUploadUsersCsvMutation,
  useGetBulkUserImportJobQuery,
  // Operations
  useGetOperationsQuery,
  useCreateOperationMutation,
  useAttachGideonToOperationMutation,
  useAddEventSummaryMutation,
  useGetZonesQuery,
  useCreateZoneMutation,
  useUpdateZoneRestrictionMutation,
  // Roles
  useGetRolesQuery,
  useUpdateUserRolesMutation,
  useGetNotificationsQuery,
  useRegisterPushTokenMutation,
  useCreateBroadcastMutation,
  useGetBroadcastReceiptsQuery,
  useRecallBroadcastMutation,
  useGetBroadcastsQuery,
  useGetUnitsQuery,
  useAssignUnitHeadMutation,
  useRemoveUnitHeadMutation,
  useGetSubUnitsQuery,
  useCreateSubUnitMutation,
  useUpdateSubUnitMutation,
  useDeleteSubUnitMutation,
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
 useCreateParkingZoneMutation,
  useCheckPlateQuery,
  useLazyCheckPlateQuery, // <-- *** THIS IS THE FIX ***
  useGetParkingZonesQuery,
  useAssignParkingZoneMutation,
  useUpdateParkingAssignmentMutation,
  useRegisterVehicleMutation,
  useGetVehiclesQuery,
  useAttachOwnerToVehicleMutation,
  useUpdateVehicleStatusMutation,
  useUpdateParkingZoneCapacityMutation,
  useSetParkingZoneOpenMutation,
  // Incidents
  useReportIncidentMutation,
  useGetIncidentsQuery,
  useGetMyLeadershipDashboardQuery,
  useGetAllIncidentsForExportQuery,
  useGetRecurringRiskPatternsQuery,
  useGetIncidentsByUserQuery,
  useGetAssignedIncidentsQuery,
  useGetIncidentsByUnitQuery,
  useEscalateIncidentToAdminMutation,
  useEscalateIncidentToQRFMutation,
  useReassignIncidentMutation,
  useUpdateIncidentStatusMutation,
  useUpdateIncidentDetailsMutation,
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
  useCreateShiftMutation,
  useModifyShiftTimeMutation,
  useAssignShiftMutation,
  useAddShiftTagMutation,
  useBatchCreateShiftsMutation,
  useDeleteShiftMutation,
  useCompleteShiftMutation,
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

  // AI Chat
  useQueryAIMutation,

  // Transport Unit
  useGetTransportDashboardOverviewQuery,
  useGetTransportProgramsQuery,
  useGetTransportProgramByIdQuery,
  useCreateTransportProgramMutation,
  useUpdateTransportProgramMutation,
  useUpdateTransportProgramStatusMutation,
  useDeleteTransportProgramMutation,
  useGetProgramCreatableOperationsQuery,
  useGetEligibleCoordinatorsQuery,
  useGetEligibleConductorsQuery,
  useGetTransportRoutesQuery,
  useGetTransportRoutesByProgramQuery,
  useGetTransportRouteByIdQuery,
  useCreateTransportRouteMutation,
  useUpdateTransportRouteMutation,
  useUpdateTransportRouteStatusMutation,
  usePauseTransportRouteMutation,
  useResumeTransportRouteMutation,
  useDeleteTransportRouteMutation,
  useGetMyAssignedRouteQuery,
  useSubmitCoordinatorDataMutation,
  useAssignCoordinatorMutation,
  useRemoveCoordinatorMutation,
  useGetTransportVehiclesQuery,
  useGetTransportVehicleByIdQuery,
  useGetTransportVehicleHistoryQuery,
  useCreateTransportVehicleMutation,
  useUpdateTransportVehicleMutation,
  useDeleteTransportVehicleMutation,
  useAssignVehicleToRouteMutation,
  useGetVehicleAssignmentsByRouteQuery,
  useGetVehicleAssignmentsByProgramQuery,
  useUpdateVehicleAssignmentStatusMutation,
  useRemoveVehicleAssignmentMutation,
  useCreateVehicleRequestMutation,
  useGetPendingVehicleRequestsQuery,
  useGetVehicleRequestsByRouteQuery,
  useFulfillVehicleRequestMutation,
  useAssignConductorMutation,
  useSubmitConductorReportMutation,
  useGetMyConductorAssignmentsQuery,
  useGetTransportAlertsQuery,
  useGetTransportAlertByIdQuery,
  useCreateTransportAlertMutation,
  useResolveTransportAlertMutation,
  useMarkTransportAlertInProgressMutation,
  useGetActiveAlertCountQuery,
  useGetTransportShiftsQuery,
  useGetTransportShiftsByProgramQuery,
  useGetMyTransportShiftsQuery,
  useCreateTransportShiftMutation,
  useUpdateTransportShiftMutation,
  useCheckInOutShiftMutation,
  useDeleteTransportShiftMutation,
  useCreateShiftHandoverMutation,
  useGetShiftHandoversByProgramQuery,
  useGetMyIncomingHandoversQuery,
  useAcknowledgeShiftHandoverMutation,
  useGetReturnTransportStatusQuery,
  useSubmitReturnDataMutation,
  useAssignReturnVehicleMutation,
  useUpdateReturnVehicleStatusMutation,
  useGetTransportOperationsLogQuery,
  useGetTransportMessagesQuery,
  useSubmitTransportMessageMutation,
  useEscalateTransportAlertMutation,

  // Badges
  useCreateBadgeMutation,
  useGetBadgesQuery,
  useGetBadgeByIdQuery,
  useGetBadgeByNumberQuery,
  useUpdateBadgeMutation,
  useRevokeBadgeMutation,
  useActivateBadgeMutation,
  useReportLostBadgeMutation,
  useReprintBadgeMutation,
  useMarkBadgePrintedMutation,
  useGetExpiredBadgesQuery,
  useGetBadgeActivitiesQuery,
  useGetBadgeActivitiesByIdQuery,
  // VIP Passes
  useCreateVipPassMutation,
  useGetVipPassesQuery,
  useUpdateVipPassMutation,
  useDeleteVipPassMutation,
  useCreateVipMemberMutation,
  useGetVipMembersQuery,
  useSearchVipMembersQuery,
  useUpdateVipMemberMutation,
  useDeleteVipMemberMutation,
  useFlagVipMemberMutation,
  useUnflagVipMemberMutation,
  useCheckInVipMemberMutation,
  useCheckOutVipMemberMutation,
  useGetVipVisitHistoryQuery,
  // Performance
  useGetMemberPerformanceQuery,
  useGetUnitPerformanceQuery,
  useGetUnitMemberPerformanceQuery,
  useGetAllUnitsPerformanceQuery,
  // Lost Pass Request
  useCreateLostPassRequestMutation,
  useGetLostPassRequestsQuery,
  useGetMyLostPassRequestsQuery,
  useGetLostPassRequestByIdQuery,
  useApproveLostPassRequestMutation,
  useRejectLostPassRequestMutation,
  useResolveLostPassRequestMutation,
  // Rule Engine
  useGetTriggersQuery,
  useCreateTriggerMutation,
  useUpdateTriggerMutation,
  useGetTriggerLogsQuery,
  useGetSpecialRoleAssignmentsQuery,
  useCreateSpecialRoleAssignmentMutation,
  useDeleteSpecialRoleAssignmentMutation,
  useSetRosterLeadMutation,
  useUnsetRosterLeadMutation,
  // VIP Vehicles
  useGetVipVehiclesQuery,
  useGetVipVehicleByIdQuery,
  useGetVipVehicleByPlateQuery,
  useLazyGetVipVehicleByPlateQuery,
  useCreateVipVehicleMutation,
  useUpdateVipVehicleMutation,
  useDeleteVipVehicleMutation,
  useMarkVipVehicleEntryMutation,
  useMarkVipVehicleExitMutation,
  useBlockVipVehicleMutation,
  useUnblockVipVehicleMutation,
  useGetVipVehiclesOnPremisesQuery,
  useGetVipVehicleActivitiesQuery,
  // Operations: search / archive / linked reports
  useSearchOperationsQuery,
  useArchiveOperationMutation,
  useGetOperationReportsQuery,
  useGetGideonOperationsQuery,
  useSendOperationReportMutation,
  // Real server-side notifications
  useGetAppNotificationsQuery,
  useMarkAppNotificationReadMutation,
  useMarkAllAppNotificationsReadMutation,
  // Shift check-in/check-out
  useStartShiftMutation,
  useEndShiftMutation,
  useGetOnDutyPersonnelQuery,
  // Self-service password change
  useLogoutUserMutation,
  useChangePasswordMutation,
} = apiSlice;
