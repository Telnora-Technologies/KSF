# Crowd Control Screens - API Integration Analysis

## Overview

This document analyzes the 5 screens in `src/features/crowd_control/screens/` to determine which API endpoints are integrated and which are missing.

---

## Screen-by-Screen Analysis

### 1. CommandCenterScreen.tsx

**Purpose**: Central command hub for crowd control operations with team status, action logging, voice communications, and live activity feed.

**Current API Integration**: ❌ **NONE**

**Data Currently Hardcoded**:
- Team members status (lines 87-91)
- Action logs (lines 93-97)
- Live activity feed (lines 99-103)
- Control actions (lines 105-110)

**Required API Endpoints**:

| Feature | Endpoint | Method | Status |
|---------|----------|--------|--------|
| Team Status | `GET /api/v1/admin/users` | GET | Available in apiSlice |
| User Locations | `GET /api/v1/admin/users/locations` | GET | Available in apiSlice |
| Incidents Feed | `GET /api/v1/incident` | GET | Available in apiSlice |
| Broadcasts | `GET /api/v1/broadcast` | GET | Available in apiSlice |
| Create Broadcast | `POST /api/v1/broadcast` | POST | Available in apiSlice |
| Chat Rooms | `GET /api/v1/chat/rooms` | GET | **NOT in apiSlice** |
| Send Message | `POST /api/v1/chat/rooms/{id}/messages` | POST | **NOT in apiSlice** |

**Recommendations**:
- Integrate `useGetUsersQuery()` for team members
- Integrate `useGetUsersLocationsQuery()` for real-time locations
- Integrate `useGetIncidentsQuery()` for live activity feed
- Add Chat/Messaging endpoints to apiSlice for voice communications

---

### 2. IncidentLoggingScreen.tsx

**Purpose**: Log and manage incidents with quick reporting form and active incident tracking.

**Current API Integration**: ✅ **PARTIAL**

**Integrated APIs**:
- [`useGetIncidentsQuery()`](src/features/crowd_control/screens/IncidentLoggingScreen.tsx:18) - Fetches incidents list

**Data Currently Hardcoded**:
- Quick Incident Report form submission (not connected)
- Call QRF / Resolve actions (not connected)

**Required API Endpoints**:

| Feature | Endpoint | Method | Status |
|---------|----------|--------|--------|
| Get Incidents | `GET /api/v1/incident` | GET | ✅ Integrated |
| Create Incident | `POST /api/v1/incident` | POST | Available but NOT connected to form |
| Update Status | `PUT /api/v1/incident/status/{id}` | PUT | Available but NOT connected |
| Update Details | `PUT /api/v1/incident/details/{id}` | PUT | Available but NOT connected |

**Recommendations**:
- Connect the "Log Incident" button to `useReportIncidentMutation()`
- Connect "Resolve" action to `useUpdateIncidentStatusMutation()`
- Add incident type dropdown options from backend or constants

---

### 3. ParkingZoneMapScreen.tsx

**Purpose**: Interactive map showing parking zones with capacity, pending vehicle assignments, and zone management.

**Current API Integration**: ✅ **PARTIAL**

**Integrated APIs**:
- [`useGetParkingZonesQuery()`](src/features/crowd_control/screens/ParkingZoneMapScreen.tsx:18) - Fetches parking zones
- [`useGetVehiclesQuery()`](src/features/crowd_control/screens/ParkingZoneMapScreen.tsx:18) - Fetches vehicles

**Data Currently Hardcoded**:
- Pending assignments derived from vehicles (mock transformation)
- Zone management actions (Close Zone, Open Zone, etc.)

**Required API Endpoints**:

| Feature | Endpoint | Method | Status |
|---------|----------|--------|--------|
| Get Parking Zones | `GET /api/v1/traffic_control/parking_zones` | GET | ✅ Integrated |
| Get Vehicles | `GET /api/v1/traffic_control/vehicles` | GET | ✅ Integrated |
| Create Assignment | `POST /api/v1/traffic_control/assignments` | POST | Available but NOT connected |
| Close/Open Zone | `PATCH /api/v1/traffic_control/parking_zones/{id}/open` | PATCH | Available but NOT connected |
| Update Capacity | `PATCH /api/v1/traffic_control/parking_zones/{id}/capacity` | PATCH | Available but NOT connected |
| Generate QR | N/A | N/A | No endpoint available |

**Recommendations**:
- Connect "Assign" button to `useAssignParkingZoneMutation()`
- Connect "Close Zone" / "Open Zone" to `useSetParkingZoneOpenMutation()`
- Connect "Capacity Alert" to `useUpdateParkingZoneCapacityMutation()`

---

### 4. ReportIncidentScreen.tsx

**Purpose**: Detailed incident reporting form with incident type, severity, location, media attachments, and team notifications.

**Current API Integration**: ✅ **PARTIAL**

**Integrated APIs**:
- [`useGetBroadcastsQuery()`](src/features/crowd_control/screens/ReportIncidentScreen.tsx:17) - For notification badge count

**Data Currently Hardcoded**:
- Incident types (lines 90-97)
- Severity levels (lines 99-103)
- Form submission (not connected)

**Required API Endpoints**:

| Feature | Endpoint | Method | Status |
|---------|----------|--------|--------|
| Get Broadcasts | `GET /api/v1/broadcast` | GET | ✅ Integrated |
| Create Incident | `POST /api/v1/incident` | POST | Available but NOT connected |
| Upload Media | N/A | N/A | Need media upload endpoint |
| Get Zones | `GET /api/v1/operations/zone` | GET | Available but NOT connected |

**Incident Create Payload Structure** (from ALL_ENDPOINTS.md):
```json
{
  "type": "string (required)",
  "description": "string (required)",
  "severity": "string (required, e.g., 'minor', 'moderate', 'critical')",
  "incident_location": {
    "longitude": -74.006,
    "latitude": 40.7128,
    "address": "string (required)",
    "region": "string (required)"
  },
  "media_urls": "string (optional)",
  "assigned_to": 123
}
```

**Recommendations**:
- Connect "Submit Report" to `useReportIncidentMutation()`
- Connect "Submit as Emergency" to same mutation with high severity
- Integrate `useGetZonesQuery()` for zone dropdown
- Add media upload functionality (may need new endpoint)

---

### 5. TeamCommunicationScreen.tsx

**Purpose**: Team communication hub with emergency broadcasts, active channels, quick commands, staff status, and recent messages.

**Current API Integration**: ❌ **NONE**

**Data Currently Hardcoded**:
- Emergency buttons (lines 116-121)
- Active channels (lines 123-127)
- Quick commands (lines 129-134)
- Staff status (lines 136-140)
- Recent messages (lines 142-145)

**Required API Endpoints**:

| Feature | Endpoint | Method | Status |
|---------|----------|--------|--------|
| Create Broadcast | `POST /api/v1/broadcast` | POST | Available but NOT connected |
| Get Chat Rooms | `GET /api/v1/chat/rooms` | GET | **NOT in apiSlice** |
| Create Chat Room | `POST /api/v1/chat/rooms` | POST | **NOT in apiSlice** |
| Get Room Messages | `GET /api/v1/chat/rooms/{id}/messages` | GET | **NOT in apiSlice** |
| Send Message | `POST /api/v1/chat/rooms/{id}/messages` | POST | **NOT in apiSlice** |
| Get Room Members | `GET /api/v1/chat/rooms/{id}/members` | GET | **NOT in apiSlice** |
| Get Users | `GET /api/v1/admin/users` | GET | Available in apiSlice |
| Get User Locations | `GET /api/v1/admin/users/locations` | GET | Available in apiSlice |
| Direct Messages | `POST /api/v1/messages` | POST | **NOT in apiSlice** |
| Get Conversations | `GET /api/v1/messages` | GET | **NOT in apiSlice** |

**Recommendations**:
- Add Chat Room endpoints to apiSlice
- Add Direct Message endpoints to apiSlice
- Connect emergency broadcast buttons to `useCreateBroadcastMutation()`
- Integrate `useGetUsersQuery()` for staff status
- Consider WebSocket integration for real-time messaging

---

## Summary: Missing API Endpoints in apiSlice

The following endpoints from `ALL_ENDPOINTS.md` are **NOT yet implemented** in [`apiSlice.ts`](src/state/features/apiSlice.ts):

### Chat & Messaging (Section 3)
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/v1/chat/rooms` | POST | Create chat room |
| `/api/v1/chat/rooms` | GET | Get all chat rooms |
| `/api/v1/chat/rooms/{id}` | GET | Get specific chat room |
| `/api/v1/chat/rooms/{id}` | PUT | Update chat room |
| `/api/v1/chat/rooms/{id}` | DELETE | Delete chat room |
| `/api/v1/chat/rooms/{id}/messages` | POST | Send message |
| `/api/v1/chat/rooms/{id}/messages` | GET | Get messages |
| `/api/v1/chat/rooms/{id}/members` | GET | Get room members |
| `/api/v1/chat/rooms/{id}/members` | POST | Add member |
| `/api/v1/chat/rooms/{id}/mark-read` | POST | Mark as read |
| `/api/v1/messages` | POST | Send direct message |
| `/api/v1/messages` | GET | Get conversations |

### Crowd Control (Section 12)
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/v1/crowd_control` | GET | Health check (minimal) |

---

## Integration Status Summary

| Screen | API Integration | Status |
|--------|-----------------|--------|
| CommandCenterScreen | 0% | ❌ All hardcoded |
| IncidentLoggingScreen | 40% | ⚠️ Read-only, no mutations connected |
| ParkingZoneMapScreen | 50% | ⚠️ Read-only, no mutations connected |
| ReportIncidentScreen | 10% | ⚠️ Only broadcast count |
| TeamCommunicationScreen | 0% | ❌ All hardcoded |

---

## Recommended Implementation Priority

### High Priority
1. **Connect existing mutations** to UI buttons in IncidentLoggingScreen and ParkingZoneMapScreen
2. **Add Chat endpoints** to apiSlice for TeamCommunicationScreen
3. **Connect ReportIncidentScreen** form to `useReportIncidentMutation()`

### Medium Priority
4. **Integrate user data** in CommandCenterScreen using existing queries
5. **Add Direct Message endpoints** to apiSlice
6. **Connect zone management actions** in ParkingZoneMapScreen

### Low Priority
7. **WebSocket integration** for real-time updates
8. **Media upload functionality** for incident reports
9. **Voice communication** features (may require additional backend support)

---

## Code Changes Required

### 1. Add Chat Endpoints to apiSlice.ts

```typescript
// Chat Room Types
export interface ChatRoom {
  id: number;
  name: string;
  description?: string;
  is_private: boolean;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: number;
  room_id: number;
  sender_id: number;
  content: string;
  message_type: string;
  created_at: string;
}

// Add to endpoints builder:
getChatRooms: builder.query<ChatRoom[], void>({
  query: () => 'chat/rooms',
  transformResponse: (response: { data: ChatRoom[] }) => response.data || [],
  providesTags: ['ChatRoom'],
}),

createChatRoom: builder.mutation<ChatRoom, { name: string; description?: string; is_private?: boolean; member_ids?: number[] }>({
  query: (body) => ({
    url: 'chat/rooms',
    method: 'POST',
    body,
  }),
  invalidatesTags: ['ChatRoom'],
}),

getChatMessages: builder.query<ChatMessage[], number>({
  query: (roomId) => `chat/rooms/${roomId}/messages`,
  transformResponse: (response: { data: ChatMessage[] }) => response.data || [],
  providesTags: (result, error, roomId) => [{ type: 'ChatMessage', id: roomId }],
}),

sendChatMessage: builder.mutation<ChatMessage, { roomId: number; content: string; message_type?: string }>({
  query: ({ roomId, ...body }) => ({
    url: `chat/rooms/${roomId}/messages`,
    method: 'POST',
    body,
  }),
  invalidatesTags: (result, error, { roomId }) => [{ type: 'ChatMessage', id: roomId }],
}),
```

### 2. Connect Mutations in Screens

Each screen needs to import and use the appropriate mutations:

```typescript
// Example for IncidentLoggingScreen
import { useReportIncidentMutation, useUpdateIncidentStatusMutation } from '../../../state/features/apiSlice';

const [reportIncident, { isLoading: isReporting }] = useReportIncidentMutation();
const [updateStatus] = useUpdateIncidentStatusMutation();

// Connect to Log Incident button
const handleLogIncident = async () => {
  await reportIncident({ payload: incidentData });
};

// Connect to Resolve button
const handleResolve = async (incidentId: number) => {
  await updateStatus({ id: incidentId, payload: { status: 'Closed' } });
};
```
