import { createApi } from '@reduxjs/toolkit/query/react';
// `apiClient` is dynamically imported inside `axiosBaseQuery` to avoid circular imports
import {
  User,
  UserRole,
  Notification,
  Unit,
  SubUnit,
  NewUnitPayload,
  UpdateUnitPayload,
  AttachUnitPayload,
  NewSubUnitPayload,
  UpdateSubUnitPayload,
  AttachSubUnitPayload,
  Workforce,
  Department,
  Region,
  NewWorkforcePayload,
  NewDepartmentPayload,
  NewRegionPayload,
  TrainingMaterial,
  CreateTrainingMaterialRequest,
  AuditLog,
  Incident,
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
  BlacklistCheck,
  Broadcast,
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
  GeofenceZone,
  CreateGeofencePayload,
  UpdateGeofencePayload,
  GeofenceAlert,
  UserGeofenceStatus,
  CheckGeofencePayload,
} from '../../types';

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

export interface CreateBadgePayload {
  first_name: string;
  last_name: string;
  contact: string;
  photo: string; // base64 encoded
  company: string;
  role: string;
  area_access: string[];
  start_time: string; // ISO 8601 format
  end_time: string; // ISO 8601 format
}

export interface UpdateBadgePayload {
  id: number;
  first_name?: string;
  last_name?: string;
  contact?: string;
  photo?: string;
  company?: string;
  role?: string;
  area_access?: string[];
  start_time?: string;
  end_time?: string;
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

export interface CreateVipPassPayload {
  first_name: string;
  last_name: string;
  contact: string;
  photo?: string; // base64 encoded
  pass_number?: string; // auto-generated if not provided
  access_level: 'VIP' | 'SPECIAL' | 'ALL_ACCESS';
  area_access: string[];
  start_time: string; // ISO 8601 format
  end_time: string; // ISO 8601 format
  sponsor?: string;
}

// Chat Room Types
export type ChatRoomType = 'custom' | 'unit' | 'sub_unit' | 'announce' | 'direct' | 'group' | 'role_based' | 'department';
export type MemberRole = 'owner' | 'admin' | 'moderator' | 'member';
export type MessageType = 'text' | 'image' | 'file' | 'system';

export interface ChatRoom {
  id: number;
  name: string;
  description?: string;
  room_type: ChatRoomType;
  creator_id: number;
  unit_id?: number;
  sub_unit_id?: number;
  is_private: boolean;
  is_announce_only: boolean;
  allowed_roles?: string[];
  last_message?: ChatMessage;
  unread_count?: number;
  member_count?: number;
  created_at: string;
  updated_at: string;
}

export interface CreateChatRoomPayload {
  name: string;
  description?: string;
  room_type?: ChatRoomType;
  is_private?: boolean;
  is_announce_only?: boolean;
  member_ids?: number[];
  allowed_roles?: string[];
  unit_id?: number;
}

export interface UpdateChatRoomPayload {
  name?: string;
  description?: string;
  is_private?: boolean;
  is_announce_only?: boolean;
}

export interface MessageReaction {
  id: number;
  message_id: number;
  user_id: number;
  emoji: string;
  user?: {
    id: number;
    firstname: string;
    lastname: string;
  };
  created_at: string;
}

export interface ChatMessage {
  id: number;
  room_id: number;
  sender_id: number;
  sender?: {
    id: number;
    firstname: string;
    lastname: string;
    photo?: string;
  };
  content: string;
  message_type: MessageType;
  media_urls?: string;
  reply_to_id?: number;
  reply_to?: ChatMessage;
  is_pinned: boolean;
  is_edited: boolean;
  reactions?: MessageReaction[];
  created_at: string;
  updated_at: string;
}

export interface ChatRoomMember {
  id: number;
  user_id: number;
  room_id: number;
  role: MemberRole;
  nickname?: string;
  is_muted: boolean;
  user?: {
    id: number;
    firstname: string;
    lastname: string;
    photo?: string;
  };
  joined_at: string;
}

export interface ChatRoomSettings {
  room_id: number;
  allow_message_editing: boolean;
  allow_message_deletion: boolean;
  allow_reactions: boolean;
  allow_file_sharing: boolean;
  max_file_size_mb: number;
  allowed_file_types: string;
  slow_mode_seconds: number;
}

export interface ChattableUser {
  id: number;
  firstname: string;
  lastname: string;
  photo?: string;
  role?: string;
  unit_name?: string;
  is_online: boolean;
}

// Direct Message Types
export interface DirectMessage {
  id: number;
  conversation_id: number;
  sender_id: number;
  sender?: {
    id: number;
    firstname: string;
    lastname: string;
    photo?: string;
  };
  content: string;
  is_encrypted: boolean;
  is_read: boolean;
  is_edited: boolean;
  media_urls?: string;
  created_at: string;
  updated_at: string;
}

export interface Conversation {
  id: number;
  user_id_1: number;
  user_id_2: number;
  other_user?: {
    id: number;
    firstname: string;
    lastname: string;
    photo?: string;
  };
  last_message?: DirectMessage;
  unread_count: number;
  is_blocked: boolean;
  blocked_by?: number;
  created_at: string;
  updated_at: string;
}

export interface SendDirectMessagePayload {
  user_id: number;  // recipient user id
  content: string;
  media_urls?: string;
  is_encrypted?: boolean;
  attachments?: string[];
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

import type {
  NewUserPayload,
  NewVipUserPayload,
  NewOperationPayload,
  NewZonePayload,
  Role,
  Zone,
} from '../../api';
import type { Operation } from '../../api/data';
import { logout } from './authSlice';

// Add this interface for the broadcast payload
export interface NewBroadcastPayload {
  title: string;
  type: 'text' | 'audio' | 'emergency';
  message: string;
  unit_id?: number;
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

const baseQueryWithReauth = async (args: any, api: any, extraOptions: any) => {
  const result = await axiosBaseQuery(args, api, extraOptions);
  if (result.error && result.error.status === 401) {
    api.dispatch(logout());
  }
  return result;
};

export const apiSlice = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  keepUnusedDataFor: 300,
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
    'TransportShift',
    'ReturnTransport',
    'TransportDashboard',
    'Badge',
    'ChatRoom',
    'ChatMessage',
    'DirectMessage',
    'GeofenceZone',
    'GeofenceAlert',
    'UserGeofenceStatus',
    'Performance',
    'LostPassRequest',
    'VipVehicle',
    'QRFIncident',
  ],
  endpoints: (builder) => ({
        // --- USER COUNTERS & ACTIVITY LOGS ---
        getUserCounts: builder.query<{
          total: number;
          byRole: Record<string, number>;
          byDepartment: Record<string, number>;
        }, void>({
          query: () => 'admin/users/count',
          transformResponse: (response: { success: boolean; data: any }) => response.data,
          providesTags: ['Users'],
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
      transformResponse: (response: { data: any[] }) => {
        const apiUsers = response.data || [];
        return apiUsers.map(
          (apiUser: any): User => {
            const primaryRole =
              apiUser.roles && apiUser.roles.length > 0
                ? apiUser.roles[0].role.name.toLowerCase().replace(/\s+/g, '_')
                : 'team_member';

            return {
              id: apiUser.id.toString(),
              name: `${apiUser.firstname} ${apiUser.lastname}`,
              role: primaryRole as UserRole,
              roles: (apiUser.roles || []).map((r: any) =>
                r.role?.name?.toLowerCase().replace(/\s+/g, '_')
              ).filter(Boolean) as UserRole[],
              avatar: apiUser.photo || `https://i.pravatar.cc/150?u=${apiUser.id}`,
              details: apiUser.user_name,
              unit: apiUser.unit,
              subUnit: apiUser.subUnit,
            };
          }
        );
      },
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Users' as const, id })), { type: 'Users', id: 'LIST' }]
          : [{ type: 'Users', id: 'LIST' }],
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

    // mmmm
    createUser: builder.mutation<any, NewUserPayload>({
      query: (newUser) => ({
        url: 'auth/register',
        method: 'POST',
        body: newUser,
      }),
      invalidatesTags: [{ type: 'User', id: 'LIST' }],
    }),
    // Note: Using createVipPass from BADGES section above for VIP pass creation

    uploadUsersCsv: builder.mutation<any, FormData>({
        query: (formData) => ({
            url: 'access_control/vip-passes',
            method: 'POST',
            body: formData,
            headers: {
                'Content-Type': 'multipart/form-data',
            },
        }),
        invalidatesTags: ['Users'],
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
      providesTags: ['Badge'],
    }),

    updateBadge: builder.mutation<Badge, UpdateBadgePayload>({
      query: (payload) => ({
        url: `access_control/badges/${payload.id}`,
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Badge', id }],
    }),

    revokeBadge: builder.mutation<void, number>({
      query: (id) => ({
        url: `access_control/badges/${id}/revoke`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Badge', id }],
    }),

    activateBadge: builder.mutation<void, number>({
      query: (id) => ({
        url: `access_control/badges/${id}/activate`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Badge', id }],
    }),

    reportLostBadge: builder.mutation<void, number>({
      query: (id) => ({
        url: `access_control/badges/${id}/report-lost`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Badge', id }],
    }),

    reprintBadge: builder.mutation<void, number>({
      query: (id) => ({
        url: `access_control/badges/${id}/reprint`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Badge', id }],
    }),

    markBadgePrinted: builder.mutation<void, number>({
      query: (id) => ({
        url: `access_control/badges/${id}/mark-printed`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Badge', id }],
    }),

    getExpiredBadges: builder.query<Badge[], void>({
      query: () => 'access_control/badges/expired',
      transformResponse: (response: { data: Badge[] }) => response.data || [],
      providesTags: ['Badge'],
    }),

    getBadgeActivities: builder.query<BadgeActivity[], void>({
      query: () => 'access_control/badges/activities',
      transformResponse: (response: { data: BadgeActivity[] }) => response.data || [],
      providesTags: ['Badge'],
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
            title: op.name,
            date: new Date(op.event_date).toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            }),
            time: new Date(op.event_date).toLocaleTimeString('en-US', {
              hour: '2-digit',
              minute: '2-digit',
            }),
            location: op.venue,
            gideon: op.gideon_id
              ? (op.gideon ? `${op.gideon.firstname} ${op.gideon.lastname}` : `Gideon #${op.gideon_id}`)
              : 'Not Assigned',
            gideon_id: op.gideon_id || null,
            status: op.status === 'pending' ? 'Standby' : 'Active',
            personnel: op.gideon_id ? 1 : 0,
            incidents: op.incidentCount || 0,
            checkins: op.checkinCount || 0,
            event_summary: op.event_summary || null,
          })
        );
      },
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Operation' as const, id })), { type: 'Operation', id: 'LIST' }]
          : [{ type: 'Operation', id: 'LIST' }],
    }),
    createOperation: builder.mutation<any, NewOperationPayload>({
      query: (newOperation) => ({
        url: 'operations',
        method: 'POST',
        body: newOperation,
      }),
      invalidatesTags: [{ type: 'Operation', id: 'LIST' }],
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
        invalidatesTags: [{ type: 'Operation', id: 'LIST' }],
    }),

    getZones: builder.query<Zone[], void>({
      query: () => 'operations/zone',
      transformResponse: (response: { data: Zone[] }) => response.data || [],
      providesTags: ['Zone'],
    }),

    updateZoneRestriction: builder.mutation<Zone, { id: number; restrict: boolean }>({
      query: ({ id, ...body }) => ({
        url: `operations/zone/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Zone', id }, { type: 'Zone', id: 'LIST' }],
    }),

    createZone: builder.mutation<any, NewZonePayload>({
      query: (newZone) => ({
        url: 'operations/zone/create',
        method: 'POST',
        body: newZone,
      }),
      invalidatesTags: ['Zone'],
    }),
    getRoles: builder.query<Role[], void>({
      query: () => 'auth/roles',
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
    createUnit: builder.mutation<Unit, NewUnitPayload>({
      query: (newUnit) => ({
        url: 'units',
        method: 'POST',
        body: newUnit,
      }),
      invalidatesTags: [{ type: 'Unit', id: 'LIST' }],
    }),
    updateUnit: builder.mutation<Unit, UpdateUnitPayload>({
      query: ({ id, ...body }) => ({
        url: `units/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Unit', id }],
    }),
    deleteUnit: builder.mutation<{ success: boolean; id: number }, number>({
      query: (id) => ({
        url: `units/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'Unit', id }],
    }),
    attachUnitToUser: builder.mutation<User, AttachUnitPayload>({
      query: (payload) => ({
        url: 'units',
        method: 'PATCH',
        body: payload,
      }),
      invalidatesTags: ['User'],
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
    attachSubUnitToUser: builder.mutation<User, AttachSubUnitPayload>({
      query: (payload) => ({
        url: 'units/subunits',
        method: 'PATCH',
        body: payload,
      }),
      invalidatesTags: ['User'],
    }),

    // --- WORKFORCE, DEPARTMENTS, REGIONS ---
    getWorkforce: builder.query<Workforce[], void>({
      query: () => 'workforce',
      transformResponse: (response: { data: Workforce[] }) => response.data || [],
      providesTags: ['Workforce'],
    }),
    createWorkforce: builder.mutation<Workforce, NewWorkforcePayload>({
      query: (newWorkforce) => ({
        url: 'workforce',
        method: 'POST',
        body: newWorkforce,
      }),
      invalidatesTags: ['Workforce'],
    }),
    getDepartments: builder.query<Department[], void>({
      query: () => 'workforce/department',
      transformResponse: (response: { data: Department[] }) => response.data || [],
      providesTags: ['Department'],
    }),
    createDepartment: builder.mutation<Department, NewDepartmentPayload>({
      query: (newDepartment) => ({
        url: 'workforce/department',
        method: 'POST',
        body: newDepartment,
      }),
      invalidatesTags: ['Department'],
    }),
    getRegions: builder.query<Region[], void>({
      query: () => 'workforce/region',
      transformResponse: (response: { data: Region[] }) => response.data || [],
      providesTags: ['Region'],
    }),
    createRegion: builder.mutation<Region, NewRegionPayload>({
      query: (newRegion) => ({
        url: 'workforce/region',
        method: 'POST',
        body: newRegion,
      }),
      invalidatesTags: ['Region'],
    }),

    // --- NOTIFICATIONS & BROADCASTS ---
    getNotifications: builder.query<Notification[], void>({
      query: () => 'notifications',
      transformResponse: (response: { data: Notification[] }) => response.data || [],
      providesTags: ['Notification'],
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

    // --- SYSTEM SETTINGS (LOCKDOWN) ---
    getLockdownStatus: builder.query<{ lockdown: boolean }, void>({
      query: () => 'system/lockdown',
      transformResponse: (response: { data: { lockdown: boolean } }) => response.data,
      providesTags: ['SystemSettings'],
    }),
    setLockdown: builder.mutation<{ lockdown: boolean }, boolean>({
      query: (lockdown) => ({
        url: 'system/lockdown',
        method: 'POST',
        body: { lockdown },
      }),
      transformResponse: (response: { data: { lockdown: boolean } }) => response.data,
      invalidatesTags: ['SystemSettings'],
    }),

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
          
          return {
            id: apiUser.id.toString(),
            name: fullName,
            firstname: apiUser.firstname,
            lastname: apiUser.lastname,
            role: 'team_member' as UserRole,
            roles: [] as UserRole[],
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
      providesTags: ['Users'],
    }),
    updateUserLocation: builder.mutation<any, { address: string; latitude: number; longitude: number }>({
      query: (location) => ({
        url: 'user/location',
        method: 'POST',
        body: location,
      }),
      invalidatesTags: ['Users', 'User'],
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
      invalidatesTags: [{ type: 'Incident', id: 'LIST' }],
    }),

    getIncidents: builder.query<Incident[], void>({
      query: () => 'incident', // Corrected endpoint
      transformResponse: (response: { data: Incident[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'Incident' as const, id })), { type: 'Incident', id: 'LIST' }]
          : [{ type: 'Incident', id: 'LIST' }],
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

    // Reassign incident to another unit (for Gideon)
    reassignIncident: builder.mutation<Incident, { incidentId: number; unitId: number }>({
        query: ({ incidentId, unitId }) => ({
            url: `incident/${incidentId}/reassign`,
            method: 'POST',
            body: { unit_id: unitId },
        }),
        transformResponse: (response: { data: Incident }) => response.data,
        invalidatesTags: [{ type: 'Incident', id: 'LIST' }],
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
      invalidatesTags: [{ type: 'QRFIncident', id: 'LIST' }],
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
      invalidatesTags: [{ type: 'LostFound', id: 'LIST' }],
    }),

    getLostFoundItems: builder.query<LostFoundItem[], void>({
      query: () => 'lost_and_found',
      transformResponse: (response: { data: LostFoundItem[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'LostFound' as const, id })), { type: 'LostFound', id: 'LIST' }]
          : [{ type: 'LostFound', id: 'LIST' }],
    }),

    getLostFoundItemById: builder.query<LostFoundItem, number>({
      query: (id) => `lost_and_found/${id}`,
      transformResponse: (response: { data: LostFoundItem }) => response.data,
      providesTags: (result, error, id) => [{ type: 'LostFound', id }],
    }),

    claimLostFoundItem: builder.mutation<any, number>({
      query: (id) => ({
        url: `lost_and_found/${id}/claim`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'LostFound', id }, { type: 'LostFound', id: 'LIST' }],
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
        query: () => 'escalations',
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
            url: 'check',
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

    // --- TRANSPORT UNIT ENDPOINTS ---
    // Dashboard
    getTransportDashboardOverview: builder.query<DashboardOverview, number>({
      query: (programId) => `transport/dashboard/overview?program_id=${programId}`,
      transformResponse: (response: { data: DashboardOverview }) => response.data,
      providesTags: ['TransportDashboard'],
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
      invalidatesTags: (result, error, { id }) => [{ type: 'TransportProgram', id }, 'TransportDashboard'],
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

    deleteTransportRoute: builder.mutation<void, number>({
      query: (id) => ({
        url: `transport/routes/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'TransportRoute', id: 'LIST' }],
    }),

    // Coordinators
    getMyAssignedRoute: builder.query<CoordinatorAssignedRoute, void>({
      query: () => 'transport/coordinator/my-route',
      transformResponse: (response: { data: CoordinatorAssignedRoute }) => response.data,
      providesTags: ['TransportRoute'],
    }),

    submitCoordinatorData: builder.mutation<void, { routeId: number; payload: SubmitCoordinatorDataPayload }>({
      query: ({ routeId, payload }) => ({
        url: `transport/coordinator/routes/${routeId}/data`,
        method: 'POST',
        body: payload,
      }),
      invalidatesTags: (result, error, { routeId }) => [
        { type: 'TransportRoute', id: routeId },
        'TransportDashboard',
      ],
    }),

    assignCoordinator: builder.mutation<void, { routeId: number; coordinatorId: number }>({
      query: ({ routeId, coordinatorId }) => ({
        url: `transport/routes/${routeId}/coordinators`,
        method: 'POST',
        body: { coordinator_id: coordinatorId },
      }),
      invalidatesTags: (result, error, { routeId }) => [{ type: 'TransportRoute', id: routeId }],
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
      invalidatesTags: (result, error, { alertId }) => [{ type: 'TransportAlert', id: alertId }],
    }),

    getActiveAlertCount: builder.query<number, number>({
      query: (programId) => `transport/alerts/program/${programId}/active-count`,
      transformResponse: (response: { data: number }) => response.data,
      providesTags: ['TransportAlert'],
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
      providesTags: ['TransportShift'],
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

    // --- CHAT & MESSAGING ENDPOINTS ---
    // Chat Rooms - Basic CRUD
    getChatRooms: builder.query<ChatRoom[], void>({
      query: () => 'chat/rooms',
      transformResponse: (response: { data: { rooms: ChatRoom[] } }) => response.data?.rooms || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'ChatRoom' as const, id })), { type: 'ChatRoom', id: 'LIST' }]
          : [{ type: 'ChatRoom', id: 'LIST' }],
    }),

    getChatRoomById: builder.query<ChatRoom, number>({
      query: (id) => `chat/rooms/${id}`,
      transformResponse: (response: { data: ChatRoom }) => response.data,
      providesTags: (result, error, id) => [{ type: 'ChatRoom', id }],
    }),

    createChatRoom: builder.mutation<ChatRoom, CreateChatRoomPayload>({
      query: (body) => ({
        url: 'chat/rooms',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'ChatRoom', id: 'LIST' }],
    }),

    updateChatRoom: builder.mutation<ChatRoom, { id: number; payload: UpdateChatRoomPayload }>({
      query: ({ id, payload }) => ({
        url: `chat/rooms/${id}`,
        method: 'PUT',
        body: payload,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'ChatRoom', id }],
    }),

    deleteChatRoom: builder.mutation<void, number>({
      query: (id) => ({
        url: `chat/rooms/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'ChatRoom', id: 'LIST' }],
    }),

    // Chat Rooms - Unit & Role-based
    getAvailableChatRooms: builder.query<ChatRoom[], void>({
      query: () => 'chat/rooms/available',
      transformResponse: (response: { data: { rooms: ChatRoom[] } }) => response.data?.rooms || [],
      providesTags: [{ type: 'ChatRoom', id: 'AVAILABLE' }],
    }),

    getUserUnitRooms: builder.query<ChatRoom[], void>({
      query: () => 'chat/rooms/unit',
      transformResponse: (response: { data: ChatRoom[] }) => response.data || [],
      providesTags: [{ type: 'ChatRoom', id: 'UNIT_ROOMS' }],
    }),

    getOrCreateUnitChat: builder.mutation<ChatRoom, { unit_id: number; unit_name?: string }>({
      query: (body) => ({
        url: 'chat/rooms/unit',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'ChatRoom', id: 'LIST' }, { type: 'ChatRoom', id: 'UNIT_ROOMS' }],
    }),

    createRoleBasedRoom: builder.mutation<ChatRoom, { name: string; description?: string; allowed_roles: string[] }>({
      query: (body) => ({
        url: 'chat/rooms/role-based',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'ChatRoom', id: 'LIST' }],
    }),

    joinChatRoom: builder.mutation<void, number>({
      query: (roomId) => ({
        url: `chat/rooms/${roomId}/join`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, roomId) => [
        { type: 'ChatRoom', id: roomId },
        { type: 'ChatRoom', id: 'LIST' },
      ],
    }),

    leaveChatRoom: builder.mutation<void, number>({
      query: (roomId) => ({
        url: `chat/rooms/${roomId}/leave`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, roomId) => [
        { type: 'ChatRoom', id: roomId },
        { type: 'ChatRoom', id: 'LIST' },
      ],
    }),

    // Chat Messages
    getChatMessages: builder.query<{ messages: ChatMessage[]; total: number }, { roomId: number; limit?: number; offset?: number }>({
      query: ({ roomId, limit = 50, offset = 0 }) => `chat/rooms/${roomId}/messages?limit=${limit}&offset=${offset}`,
      transformResponse: (response: { data: { messages: ChatMessage[]; total: number } }) => response.data || { messages: [], total: 0 },
      providesTags: (result, error, { roomId }) => [{ type: 'ChatMessage', id: `ROOM_${roomId}` }],
    }),

    sendChatMessage: builder.mutation<ChatMessage, { roomId: number; content: string; message_type?: MessageType; reply_to_id?: number; media_urls?: string }>({
      query: ({ roomId, ...body }) => ({
        url: `chat/rooms/${roomId}/messages`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (result, error, { roomId }) => [{ type: 'ChatMessage', id: `ROOM_${roomId}` }, { type: 'ChatRoom', id: roomId }],
    }),

    editChatMessage: builder.mutation<ChatMessage, { messageId: number; content: string }>({
      query: ({ messageId, content }) => ({
        url: `chat/messages/${messageId}`,
        method: 'PUT',
        body: { content },
      }),
      invalidatesTags: ['ChatMessage'],
    }),

    deleteChatMessage: builder.mutation<void, number>({
      query: (messageId) => ({
        url: `chat/messages/${messageId}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['ChatMessage'],
    }),

    searchChatMessages: builder.query<ChatMessage[], { roomId: number; query: string }>({
      query: ({ roomId, query }) => `chat/rooms/${roomId}/messages/search?q=${encodeURIComponent(query)}`,
      transformResponse: (response: { data: { messages: ChatMessage[] } }) => response.data?.messages || [],
    }),

    // Message Reactions
    addReaction: builder.mutation<void, { roomId: number; messageId: number; emoji: string }>({
      query: ({ roomId, messageId, emoji }) => ({
        url: `chat/rooms/${roomId}/messages/${messageId}/reactions`,
        method: 'POST',
        body: { emoji },
      }),
      invalidatesTags: (result, error, { roomId }) => [{ type: 'ChatMessage', id: `ROOM_${roomId}` }],
    }),

    removeReaction: builder.mutation<void, { roomId: number; messageId: number; emoji: string }>({
      query: ({ roomId, messageId, emoji }) => ({
        url: `chat/rooms/${roomId}/messages/${messageId}/reactions`,
        method: 'DELETE',
        body: { emoji },
      }),
      invalidatesTags: (result, error, { roomId }) => [{ type: 'ChatMessage', id: `ROOM_${roomId}` }],
    }),

    getReactions: builder.query<MessageReaction[], { roomId: number; messageId: number }>({
      query: ({ roomId, messageId }) => `chat/rooms/${roomId}/messages/${messageId}/reactions`,
      transformResponse: (response: { data: MessageReaction[] }) => response.data || [],
    }),

    // Message Pinning
    pinMessage: builder.mutation<void, { roomId: number; messageId: number }>({
      query: ({ roomId, messageId }) => ({
        url: `chat/rooms/${roomId}/messages/${messageId}/pin`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, { roomId }) => [{ type: 'ChatMessage', id: `ROOM_${roomId}` }],
    }),

    unpinMessage: builder.mutation<void, { roomId: number; messageId: number }>({
      query: ({ roomId, messageId }) => ({
        url: `chat/rooms/${roomId}/messages/${messageId}/unpin`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, { roomId }) => [{ type: 'ChatMessage', id: `ROOM_${roomId}` }],
    }),

    getPinnedMessages: builder.query<ChatMessage[], number>({
      query: (roomId) => `chat/rooms/${roomId}/messages/pinned`,
      transformResponse: (response: { data: ChatMessage[] }) => response.data || [],
    }),

    // Chat Room Members
    getChatRoomMembers: builder.query<ChatRoomMember[], number>({
      query: (roomId) => `chat/rooms/${roomId}/members`,
      transformResponse: (response: { data: ChatRoomMember[] }) => response.data || [],
      providesTags: (result, error, roomId) => [{ type: 'ChatRoom', id: `MEMBERS_${roomId}` }],
    }),

    getChatRoomMembersWithDetails: builder.query<ChatRoomMember[], number>({
      query: (roomId) => `chat/rooms/${roomId}/members/details`,
      transformResponse: (response: { data: ChatRoomMember[] }) => response.data || [],
      providesTags: (result, error, roomId) => [{ type: 'ChatRoom', id: `MEMBERS_${roomId}` }],
    }),

    addChatRoomMember: builder.mutation<void, { roomId: number; user_id?: number; user_ids?: number[]; role?: MemberRole }>({
      query: ({ roomId, ...body }) => ({
        url: `chat/rooms/${roomId}/members`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (result, error, { roomId }) => [{ type: 'ChatRoom', id: `MEMBERS_${roomId}` }],
    }),

    removeChatRoomMember: builder.mutation<void, { roomId: number; userId: number }>({
      query: ({ roomId, userId }) => ({
        url: `chat/rooms/${roomId}/members/${userId}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, { roomId }) => [{ type: 'ChatRoom', id: `MEMBERS_${roomId}` }],
    }),

    updateMemberRole: builder.mutation<void, { roomId: number; user_id: number; new_role: MemberRole }>({
      query: ({ roomId, ...body }) => ({
        url: `chat/rooms/${roomId}/members/role`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (result, error, { roomId }) => [{ type: 'ChatRoom', id: `MEMBERS_${roomId}` }],
    }),

    transferOwnership: builder.mutation<void, { roomId: number; new_owner_id: number }>({
      query: ({ roomId, new_owner_id }) => ({
        url: `chat/rooms/${roomId}/transfer-ownership`,
        method: 'POST',
        body: { new_owner_id },
      }),
      invalidatesTags: (result, error, { roomId }) => [{ type: 'ChatRoom', id: roomId }, { type: 'ChatRoom', id: `MEMBERS_${roomId}` }],
    }),

    // Member Settings
    toggleMuteRoom: builder.mutation<{ is_muted: boolean }, number>({
      query: (roomId) => ({
        url: `chat/rooms/${roomId}/mute`,
        method: 'POST',
      }),
      transformResponse: (response: { data: { is_muted: boolean } }) => response.data,
    }),

    setNickname: builder.mutation<void, { roomId: number; nickname: string }>({
      query: ({ roomId, nickname }) => ({
        url: `chat/rooms/${roomId}/nickname`,
        method: 'PUT',
        body: { nickname },
      }),
    }),

    // Room Settings
    getRoomSettings: builder.query<ChatRoomSettings, number>({
      query: (roomId) => `chat/rooms/${roomId}/settings`,
      transformResponse: (response: { data: ChatRoomSettings }) => response.data,
    }),

    updateRoomSettings: builder.mutation<void, ChatRoomSettings>({
      query: (settings) => ({
        url: `chat/rooms/${settings.room_id}/settings`,
        method: 'PUT',
        body: settings,
      }),
    }),

    // Read Status
    markChatRoomRead: builder.mutation<void, number>({
      query: (roomId) => ({
        url: `chat/rooms/${roomId}/mark-read`,
        method: 'POST',
      }),
      invalidatesTags: (result, error, roomId) => [{ type: 'ChatRoom', id: roomId }],
    }),

    getUnreadCount: builder.query<{ count: number }, number>({
      query: (roomId) => `chat/rooms/${roomId}/unread-count`,
      transformResponse: (response: { data: { count: number } }) => response.data,
    }),

    // --- DIRECT MESSAGES ENDPOINTS ---
    sendDirectMessage: builder.mutation<{ message: DirectMessage; conversation: Conversation }, SendDirectMessagePayload>({
      query: (body) => ({
        url: 'messages',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['DirectMessage'],
    }),

    getConversations: builder.query<{ conversations: Array<{ conversation: Conversation; unread_count: number }>; total: number }, { limit?: number; offset?: number } | void>({
      query: (params) => {
        const limit = (params as any)?.limit || 20;
        const offset = (params as any)?.offset || 0;
        return `messages?limit=${limit}&offset=${offset}`;
      },
      transformResponse: (response: { data: { conversations: Array<{ conversation: Conversation; unread_count: number }>; total: number } }) => response.data || { conversations: [], total: 0 },
      providesTags: ['DirectMessage'],
    }),

    getConversationMessages: builder.query<{ conversation: Conversation; messages: DirectMessage[]; total: number; unread_count: number }, { conversationId: number; limit?: number; offset?: number }>({
      query: ({ conversationId, limit = 50, offset = 0 }) => `messages/conversation/${conversationId}?limit=${limit}&offset=${offset}`,
      transformResponse: (response: { data: { conversation: Conversation; messages: DirectMessage[]; total: number; unread_count: number } }) => response.data,
      providesTags: (result, error, { conversationId }) => [{ type: 'DirectMessage', id: `CONV_${conversationId}` }],
    }),

    startOrGetConversation: builder.mutation<Conversation, { user_id: number }>({
      query: (body) => ({
        url: 'messages/conversation/start',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['DirectMessage'],
    }),

    getConversationByUser: builder.query<Conversation, number>({
      query: (userId) => `messages/conversation/user/${userId}`,
      transformResponse: (response: { data: Conversation }) => response.data,
    }),

    editDirectMessage: builder.mutation<DirectMessage, { messageId: number; content: string }>({
      query: ({ messageId, content }) => ({
        url: `messages/message/${messageId}`,
        method: 'PUT',
        body: { content },
      }),
      invalidatesTags: ['DirectMessage'],
    }),

    deleteDirectMessage: builder.mutation<void, number>({
      query: (messageId) => ({
        url: `messages/message/${messageId}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['DirectMessage'],
    }),

    searchDirectMessages: builder.query<DirectMessage[], { conversationId: number; query: string }>({
      query: ({ conversationId, query }) => `messages/conversation/${conversationId}/search?q=${encodeURIComponent(query)}`,
      transformResponse: (response: { data: { messages: DirectMessage[] } }) => response.data?.messages || [],
    }),

    markConversationRead: builder.mutation<void, number>({
      query: (conversationId) => ({
        url: `messages/conversation/${conversationId}/read`,
        method: 'POST',
      }),
      invalidatesTags: ['DirectMessage'],
    }),

    toggleBlockConversation: builder.mutation<{ is_blocked: boolean }, number>({
      query: (conversationId) => ({
        url: `messages/conversation/${conversationId}/block`,
        method: 'POST',
      }),
      transformResponse: (response: { data: { is_blocked: boolean } }) => response.data,
      invalidatesTags: ['DirectMessage'],
    }),

    // User Discovery for DMs
    getChattableUsers: builder.query<{ users: ChattableUser[]; total: number }, { search?: string; limit?: number; offset?: number } | void>({
      query: (params) => {
        const search = (params as any)?.search || '';
        const limit = (params as any)?.limit || 20;
        const offset = (params as any)?.offset || 0;
        let url = `messages/users?limit=${limit}&offset=${offset}`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        return url;
      },
      transformResponse: (response: { data: { users: ChattableUser[]; total: number } }) => response.data || { users: [], total: 0 },
    }),

    getTeamMembers: builder.query<ChattableUser[], void>({
      query: () => 'messages/users/team',
      transformResponse: (response: { data: ChattableUser[] }) => response.data || [],
    }),

    getUnitHead: builder.query<ChattableUser, void>({
      query: () => 'messages/users/unit-head',
      transformResponse: (response: { data: ChattableUser }) => response.data,
    }),

    getOnlineStatuses: builder.mutation<Record<number, boolean>, { user_ids: number[] }>({
      query: (body) => ({
        url: 'messages/users/online',
        method: 'POST',
        body,
      }),
      transformResponse: (response: { data: Record<number, boolean> }) => response.data,
    }),

    // GEOFENCING ---
    createGeofenceZone: builder.mutation<GeofenceZone, CreateGeofencePayload>({
      query: (payload) => ({
        url: 'geofencing/zones',
        method: 'POST',
        data: payload,
      }),
      transformResponse: (response: { data: any }) => response.data,
      invalidatesTags: [{ type: 'GeofenceZone', id: 'LIST' }],
    }),

    getGeofenceZones: builder.query<GeofenceZone[], void>({
      query: () => 'geofencing/zones',
      transformResponse: (response: { data: GeofenceZone[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'GeofenceZone' as const, id })), { type: 'GeofenceZone', id: 'LIST' }]
          : [{ type: 'GeofenceZone', id: 'LIST' }],
    }),

    getActiveGeofenceZones: builder.query<GeofenceZone[], void>({
      query: () => 'geofencing/zones/active',
      transformResponse: (response: { data: GeofenceZone[] }) => response.data || [],
      providesTags: (result) =>
        result
          ? [...result.map(({ id }) => ({ type: 'GeofenceZone' as const, id })), { type: 'GeofenceZone', id: 'ACTIVE_LIST' }]
          : [{ type: 'GeofenceZone', id: 'ACTIVE_LIST' }],
    }),

    getGeofenceZoneById: builder.query<GeofenceZone, number>({
      query: (id) => `geofencing/zones/${id}`,
      transformResponse: (response: { data: any }) => response.data,
      providesTags: (result, error, id) => [{ type: 'GeofenceZone', id }],
    }),

    updateGeofenceZone: builder.mutation<GeofenceZone, { id: number; payload: UpdateGeofencePayload }>({
      query: ({ id, payload }) => ({
        url: `geofencing/zones/${id}`,
        method: 'PUT',
        data: payload,
      }),
      transformResponse: (response: { data: any }) => response.data,
      invalidatesTags: (result, error, { id }) => [
        { type: 'GeofenceZone', id },
        { type: 'GeofenceZone', id: 'LIST' },
        { type: 'GeofenceZone', id: 'ACTIVE_LIST' },
      ],
    }),

    deleteGeofenceZone: builder.mutation<void, number>({
      query: (id) => ({
        url: `geofencing/zones/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'GeofenceZone', id: 'LIST' }, { type: 'GeofenceZone', id: 'ACTIVE_LIST' }],
    }),

    checkUserLocation: builder.mutation<GeofenceZone[], CheckGeofencePayload>({
      query: (payload) => ({
        url: 'geofencing/check',
        method: 'POST',
        data: payload,
      }),
      transformResponse: (response: { data: GeofenceZone[] }) => response.data || [],
    }),

    checkAndTriggerAlerts: builder.mutation<void, { user_id: number; latitude: number; longitude: number }>({
      query: (payload) => ({
        url: 'geofencing/check-alerts',
        method: 'POST',
        data: payload,
      }),
      invalidatesTags: [{ type: 'GeofenceAlert', id: 'LIST' }],
    }),

    getGeofenceAlertsByZone: builder.query<GeofenceAlert[], number>({
      query: (geofenceId) => `geofencing/alerts/geofence/${geofenceId}`,
      transformResponse: (response: { data: GeofenceAlert[] }) => response.data || [],
      providesTags: (result, error, geofenceId) => [{ type: 'GeofenceAlert', id: `ZONE_${geofenceId}` }],
    }),

    getGeofenceAlertsByUser: builder.query<GeofenceAlert[], number>({
      query: (userId) => `geofencing/alerts/user/${userId}`,
      transformResponse: (response: { data: GeofenceAlert[] }) => response.data || [],
      providesTags: (result, error, userId) => [{ type: 'GeofenceAlert', id: `USER_${userId}` }],
    }),

    getUnacknowledgedGeofenceAlerts: builder.query<GeofenceAlert[], void>({
      query: () => 'geofencing/alerts/unacknowledged',
      transformResponse: (response: { data: GeofenceAlert[] }) => response.data || [],
      providesTags: [{ type: 'GeofenceAlert', id: 'UNACKNOWLEDGED' }],
    }),

    acknowledgeGeofenceAlert: builder.mutation<void, number>({
      query: (alertId) => ({
        url: `geofencing/alerts/${alertId}/acknowledge`,
        method: 'PUT',
      }),
      invalidatesTags: [{ type: 'GeofenceAlert', id: 'UNACKNOWLEDGED' }, { type: 'GeofenceAlert', id: 'LIST' }],
    }),

    getUsersInGeofence: builder.query<UserGeofenceStatus[], number>({
      query: (geofenceId) => `geofencing/zones/${geofenceId}/users`,
      transformResponse: (response: { data: UserGeofenceStatus[] }) => response.data || [],
      providesTags: (result, error, geofenceId) => [{ type: 'UserGeofenceStatus', id: `ZONE_${geofenceId}` }],
    }),

    getUserStatusesByGeofence: builder.query<UserGeofenceStatus[], number>({
      query: (geofenceId) => `geofencing/zones/${geofenceId}/statuses`,
      transformResponse: (response: { data: UserGeofenceStatus[] }) => response.data || [],
      providesTags: (result, error, geofenceId) => [{ type: 'UserGeofenceStatus', id: `STATUSES_${geofenceId}` }],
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
          total_shifts: report.members?.reduce((sum: number, m: any) => sum + (m.shifts_worked || 0), 0) || 0,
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
      providesTags: ['VipVehicle'],
    }),

    createVipVehicle: builder.mutation<VipVehicle, CreateVipVehiclePayload>({
      query: (payload) => ({
        url: 'access_control/vip-vehicles',
        method: 'POST',
        body: payload,
      }),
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
  useGetUsersByUnitQuery,
  useGetUsersBySubUnitQuery,
  useCreateUserMutation,
  useUploadUsersCsvMutation,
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
  useCreateBroadcastMutation,
  useGetBroadcastsQuery,
  useGetLockdownStatusQuery,
  useSetLockdownMutation,
  useGetUnitsQuery,
  useCreateUnitMutation,
  useUpdateUnitMutation,
  useDeleteUnitMutation,
  useAttachUnitToUserMutation,
  useAssignUnitHeadMutation,
  useRemoveUnitHeadMutation,
  useGetSubUnitsQuery,
  useCreateSubUnitMutation,
  useUpdateSubUnitMutation,
  useDeleteSubUnitMutation,
  useAttachSubUnitToUserMutation,
  useGetWorkforceQuery,
  useCreateWorkforceMutation,
  useGetDepartmentsQuery,
  useCreateDepartmentMutation,
  useGetRegionsQuery,
  useCreateRegionMutation,
  useGetUsersLocationsQuery,
  useUpdateUserLocationMutation,
  useGetUserInfoQuery,
  useCreateTrainingMutation,
  useGetAdminTrainingsQuery,
  useGetUnitTrainingsQuery,
  useGetAuditLogsQuery,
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
  useUpdateParkingZoneCapacityMutation,
  useSetParkingZoneOpenMutation,
  // Incidents
  useReportIncidentMutation,
  useGetIncidentsQuery,
  useGetAssignedIncidentsQuery,
  useGetIncidentsByUnitQuery,
  useEscalateIncidentToAdminMutation,
  useReassignIncidentMutation,
  useUpdateIncidentStatusMutation,
  useUpdateIncidentDetailsMutation,
  // QRF
  useGetQRFAssignedIncidentsQuery,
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

  // Escalations
  useGetEscalationsQuery,

  // Blacklist
  useAddToBlacklistMutation,
  useGetBlacklistQuery,
  useCheckBlacklistQuery,
  useRemoveFromBlacklistMutation,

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
  useGetTransportRoutesQuery,
  useGetTransportRoutesByProgramQuery,
  useGetTransportRouteByIdQuery,
  useCreateTransportRouteMutation,
  useUpdateTransportRouteMutation,
  useUpdateTransportRouteStatusMutation,
  useDeleteTransportRouteMutation,
  useGetMyAssignedRouteQuery,
  useSubmitCoordinatorDataMutation,
  useAssignCoordinatorMutation,
  useRemoveCoordinatorMutation,
  useGetTransportVehiclesQuery,
  useGetTransportVehicleByIdQuery,
  useCreateTransportVehicleMutation,
  useUpdateTransportVehicleMutation,
  useDeleteTransportVehicleMutation,
  useAssignVehicleToRouteMutation,
  useGetVehicleAssignmentsByRouteQuery,
  useUpdateVehicleAssignmentStatusMutation,
  useRemoveVehicleAssignmentMutation,
  useGetTransportAlertsQuery,
  useGetTransportAlertByIdQuery,
  useCreateTransportAlertMutation,
  useResolveTransportAlertMutation,
  useGetActiveAlertCountQuery,
  useGetTransportShiftsQuery,
  useGetTransportShiftsByProgramQuery,
  useGetMyTransportShiftsQuery,
  useCreateTransportShiftMutation,
  useUpdateTransportShiftMutation,
  useCheckInOutShiftMutation,
  useDeleteTransportShiftMutation,
  useGetReturnTransportStatusQuery,
  useSubmitReturnDataMutation,
  useAssignReturnVehicleMutation,
  useUpdateReturnVehicleStatusMutation,
  useGetTransportOperationsLogQuery,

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
  // Chat Rooms
  useGetChatRoomsQuery,
  useGetChatRoomByIdQuery,
  useCreateChatRoomMutation,
  useUpdateChatRoomMutation,
  useDeleteChatRoomMutation,
  useGetAvailableChatRoomsQuery,
  useGetUserUnitRoomsQuery,
  useGetOrCreateUnitChatMutation,
  useCreateRoleBasedRoomMutation,
  useJoinChatRoomMutation,
  useLeaveChatRoomMutation,
  // Chat Messages
  useGetChatMessagesQuery,
  useSendChatMessageMutation,
  useEditChatMessageMutation,
  useDeleteChatMessageMutation,
  useSearchChatMessagesQuery,
  // Message Reactions
  useAddReactionMutation,
  useRemoveReactionMutation,
  useGetReactionsQuery,
  // Message Pinning
  usePinMessageMutation,
  useUnpinMessageMutation,
  useGetPinnedMessagesQuery,
  // Chat Members
  useGetChatRoomMembersQuery,
  useGetChatRoomMembersWithDetailsQuery,
  useAddChatRoomMemberMutation,
  useRemoveChatRoomMemberMutation,
  useUpdateMemberRoleMutation,
  useTransferOwnershipMutation,
  // Member & Room Settings
  useToggleMuteRoomMutation,
  useSetNicknameMutation,
  useGetRoomSettingsQuery,
  useUpdateRoomSettingsMutation,
  // Read Status
  useMarkChatRoomReadMutation,
  useGetUnreadCountQuery,
  // Direct Messages
  useSendDirectMessageMutation,
  useGetConversationsQuery,
  useGetConversationMessagesQuery,
  useStartOrGetConversationMutation,
  useGetConversationByUserQuery,
  useEditDirectMessageMutation,
  useDeleteDirectMessageMutation,
  useSearchDirectMessagesQuery,
  useMarkConversationReadMutation,
  useToggleBlockConversationMutation,
  // User Discovery for DMs
  useGetChattableUsersQuery,
  useGetTeamMembersQuery,
  useGetUnitHeadQuery,
  useGetOnlineStatusesMutation,
  // Geofencing
  useCreateGeofenceZoneMutation,
  useGetGeofenceZonesQuery,
  useGetActiveGeofenceZonesQuery,
  useGetGeofenceZoneByIdQuery,
  useUpdateGeofenceZoneMutation,
  useDeleteGeofenceZoneMutation,
  useCheckUserLocationMutation,
  useCheckAndTriggerAlertsMutation,
  useGetGeofenceAlertsByZoneQuery,
  useGetGeofenceAlertsByUserQuery,
  useGetUnacknowledgedGeofenceAlertsQuery,
  useAcknowledgeGeofenceAlertMutation,
  useGetUsersInGeofenceQuery,
  useGetUserStatusesByGeofenceQuery,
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
} = apiSlice;
