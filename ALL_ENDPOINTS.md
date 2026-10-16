# KSF Service - Complete API Endpoints Documentation

## Overview
This document provides a comprehensive list of all API endpoints available in the KSF (Kalamoon Security Force) service. Endpoints are organized by module/feature, with their HTTP methods, paths, request bodies, and descriptions.

---

## Acting role (hat)

A person who holds several roles picks, in the role selector, the role they are **acting as** (the "hat"). The phone and the website send it on every API call:

```
X-Acting-Role: <role name>      e.g. admin, finance, secretariat, inventory, monitoring_evaluation,
                                transport_lead, gideon, quick_response, access_control, ...
```

The value is the exact role name from the roles table (case and surrounding spaces are ignored). **Only these routes follow it**, because they are the ones that show role-specific content:

| Family | Routes |
|---|---|
| Assistant | `POST /api/v1/assistant/message` (opening, sentences, steps, Yes) |
| Guide | everything under `/api/v1/guide` that uses normal sign-in (`/me`, `/topics/{id}`, `/ask`, `POST /questions`); the Admin list `GET /guide/questions` ignores the header |
| Tutor | everything under `/api/v1/tutor` (lessons, start, active, progress, history, next, summary) |

What happens:
- **Header missing or empty:** exactly as before. All of the person's roles count together (old apps, the scheduler and tests send none).
- **Header names a role the person holds** (permanent role, or a field role held through a running operation, or Gideon): the server treats the person as holding **only that role** for this request. The Assistant offers, answers and checks (every flow's "who", the opening, the briefing, the buttons, the look-ups) only for that role; the Guide shows only that role's topics and its "You are signed in as ..." line; the Tutor lists and opens only that role's lessons (plus the lessons for everyone). Finance lessons still need the Finance role **and** the Finance hat.
- **Header names a role the person does not hold (any more)** (or is not a role at all): `403` with the message `Your role changed. Please choose your role again.` on the Assistant, Guide and Tutor routes only (2026-10-15: this one fixed text replaces "That role is not yours."; the apps reload the person's roles when they see it). A role held through an operation (a roster role, Gideon) stops counting the moment that operation is no longer running, so a hat picked earlier can go stale.
- **The Gideon hat** is accepted when the person holds the Gideon role or commands a RUNNING operation. An operation that is only scheduled (coming up) does not count, because the Assistant, the Guide, the attendance checks and the greeting only look at running operations. The in-memory Gideon role of a person with no Gideon role row survives every reload of the roles.
- **Every other route ignores the header**, even a wrong one, and keeps using all of the person's roles. No existing server check was removed or loosened.

Place on an operation (the roster, team lead, Gideon): in a **field-role hat** (access_control, surveillance, crowd_control, quick_response, traffic_unit) only the person's own place in that role counts (their team-lead standing in that role, their roster row); in the **Gideon hat** only the operations they command count. In every other hat (admin, finance, inventory, secretariat, monitoring_evaluation, transport_*) no place on an operation counts for the Assistant, Guide or Tutor, so an Inventory hat never opens with "You lead the QRF team".

A "Yes" in the Assistant is tied to the hat it was shown in: the hat is part of the answers the one-time ticket is made from (the server writes it into `fields.acting_role`, overwriting anything the app sends), so a Yes shown under one hat cannot be carried out under another. What the Assistant remembers (the operation, the person, the last look-up) and the plans waiting for one Yes are kept per person AND hat (2026-10-15): nothing remembered under one hat is ever used under another, and two devices of the same person on different hats do not wipe each other's. Opening the Assistant afresh clears only that hat's memory and plans. The Guide's "coming up" lines and "send to my team lead" also follow the hat (a field-role hat: that role's roster rows only; the Gideon hat: the Gideon's own operations; any other hat: none).

## 1. Authentication & User Management (`/api/v1/auth`, `/api/v1/user`, `/api/v1/admin`)

### Public Authentication Routes (No Auth Required)

#### `GET /api/v1/auth/roles`
- **Description**: Retrieve all available user roles
- **Request Body**: None
- **Response**: Returns list of all roles

#### `POST /api/v1/auth/register`
- **Description**: Register a new user account
- **Request Body**:
```json
{
  "firstname": "string (required, 1-100 chars)",
  "lastname": "string (required, 1-100 chars)",
  "othername": "string (optional)",
  "user_name": "string (required, 3-50 chars)",
  "password": "string (required, min 8 chars)",
  "contact": "string (required)",
  "photo": "string (required, base64 encoded image)",
  "roles": [1, 2, 3]
}
```
- **Response**: Returns created user object with success message

#### `POST /api/v1/auth/login`
- **Description**: Login with credentials and receive authentication token
- **Request Body**:
```json
{
  "user_name": "string (required)",
  "password": "string (required)"
}
```
- **Response**: Returns user data and JWT token

### Protected User Routes (Auth Required)

#### `POST /api/v1/auth/logout`
- **Description**: Logout the authenticated user
- **Request Body**: None

#### `GET /api/v1/user`
- **Description**: Get the current logged-in user's profile information
- **Request Body**: None
- **Response**: Returns current user profile

#### `POST /api/v1/user/location`
- **Description**: Add or update the user's location
- **Request Body**:
```json
{
  "longitude": -74.006,
  "latitude": 40.7128,
  "address": "123 Main St, City, Country"
}
```

### Admin User Management Routes (Admin/Gideon/Unit Head Auth Required)

#### `GET /api/v1/admin/roles`
- **Description**: Retrieve all available user roles (admin view)
- **Request Body**: None

#### `POST /api/v1/admin/register`
- **Description**: Register a new user as admin
- **Request Body**:
```json
{
  "firstname": "string (required, 1-100 chars)",
  "lastname": "string (required, 1-100 chars)",
  "othername": "string (optional)",
  "user_name": "string (required, 3-50 chars)",
  "password": "string (required, min 8 chars)",
  "contact": "string (required)",
  "photo": "string (required, base64 encoded image)",
  "roles": [1, 2, 3]
}
```

#### `GET /api/v1/admin/user/{user_id}`
- **Description**: Get a specific user by ID
- **Request Body**: None

#### `GET /api/v1/admin/users`
- **Description**: Get all users in the system
- **Request Body**: None

#### `POST /api/v1/admin/other-user`
- **Description**: Create another user (non-admin user)
- **Request Body**:
```json
{
  "firstname": "string (required, 1-100 chars)",
  "lastname": "string (required, 1-100 chars)",
  "othername": "string (optional)",
  "user_name": "string (required, 3-50 chars)",
  "password": "string (required, min 8 chars)",
  "contact": "string (required)",
  "photo": "string (required, base64 encoded image)",
  "roles": [1, 2, 3]
}
```

#### `GET /api/v1/admin/other-user`
- **Description**: List all non-admin users
- **Request Body**: None

#### `PATCH /api/v1/admin/other-user/{user_id}`
- **Description**: Edit a non-admin user's information
- **Request Body**:
```json
{
  "firstname": "string (optional)",
  "lastname": "string (optional)",
  "othername": "string (optional)",
  "user_name": "string (optional)",
  "contact": "string (optional)",
  "photo": "string (optional, base64 encoded image)"
}
```

#### `PATCH /api/v1/admin/users/{user_id}/roles`
- **Description**: Update a user's roles
- **Request Body**:
```json
{
  "roles": [1, 2, 3]
}
```

#### `POST /api/v1/admin/other-user/upload`
- **Description**: Upload user data (bulk/file upload)
- **Request Body**: Form-data with file field

#### `GET /api/v1/admin/audit-logs/{user_id}`
- **Description**: Get audit logs for a specific user
- **Request Body**: None

#### `GET /api/v1/admin/users/locations`
- **Description**: Get all users' locations (longitude, latitude, address)
- **Request Body**: None

#### `GET /api/v1/admin/analytics`
- **Description**: Get analytics and statistics data
- **Request Body**: None

#### `GET /api/v1/admin/users/count`
- **Description**: Get total user count
- **Request Body**: None

#### `GET /api/v1/admin/users/activity-logs`
- **Description**: Get user activity logs
- **Request Body**: None

---

## 2. Access Control & Badges (`/api/v1/access_control`)

### Entry Badge Management (Auth Required)

#### `POST /api/v1/access_control/badges`
- **Description**: Create a new entry badge
- **Request Body**:
```json
{
  "first_name": "string (required, 1-100 chars)",
  "last_name": "string (required, 1-100 chars)",
  "contact": "string (required)",
  "photo": "string (required, base64 encoded image)",
  "company": "string (required)",
  "role": "string (required)",
  "area_access": ["Zone A", "Zone B"],
  "start_time": "2024-01-20T08:00:00Z",
  "end_time": "2024-01-20T18:00:00Z"
}
```

#### `GET /api/v1/access_control/badges`
- **Description**: Get all entry badges
- **Request Body**: None

#### `GET /api/v1/access_control/badges/{id}`
- **Description**: Get a specific entry badge by ID
- **Request Body**: None

#### `GET /api/v1/access_control/badges/badge-number/{badge_number}`
- **Description**: Get badge by badge number
- **Request Body**: None

#### `PUT /api/v1/access_control/badges/{id}`
- **Description**: Update an entry badge
- **Request Body**:
```json
{
  "first_name": "string (optional)",
  "last_name": "string (optional)",
  "contact": "string (optional)",
  "photo": "string (optional, base64 encoded image)",
  "company": "string (optional)",
  "role": "string (optional)",
  "area_access": ["Zone A", "Zone B"],
  "start_time": "2024-01-20T08:00:00Z",
  "end_time": "2024-01-20T18:00:00Z"
}
```

#### `POST /api/v1/access_control/badges/{id}/revoke`
- **Description**: Revoke an entry badge
- **Request Body**: None

#### `POST /api/v1/access_control/badges/{id}/activate`
- **Description**: Activate an entry badge
- **Request Body**: None

#### `GET /api/v1/access_control/badges/expired`
- **Description**: Get all expired badges
- **Request Body**: None

#### `POST /api/v1/access_control/badges/{id}/report-lost`
- **Description**: Report an entry badge as lost
- **Request Body**:
```json
{
  "reported_by": "string (required)",
  "notes": "string (optional)"
}
```

#### `POST /api/v1/access_control/badges/{id}/reprint`
- **Description**: Request reprinting of a badge
- **Request Body**: None

#### `POST /api/v1/access_control/badges/{id}/mark-printed`
- **Description**: Mark a badge as printed
- **Request Body**: None

#### `GET /api/v1/access_control/badges/activities`
- **Description**: Get recent badge activities
- **Request Body**: None

#### `GET /api/v1/access_control/badges/{id}/activities`
- **Description**: Get activities for a specific badge
- **Request Body**: None

### VIP Pass Management (Auth Required)

#### `POST /api/v1/access_control/vip-passes`
- **Description**: Create a new VIP pass
- **Request Body**:
```json
{
  "first_name": "string (required, 1-100 chars)",
  "last_name": "string (required, 1-100 chars)",
  "contact": "string (required)",
  "photo": "string (optional, base64 encoded image)",
  "pass_number": "string (optional, auto-generated if not provided)",
  "access_level": "string (required, e.g., 'VIP', 'SPECIAL', 'ALL_ACCESS')",
  "area_access": ["Zone A", "Zone B"],
  "start_time": "2024-01-20T08:00:00Z",
  "end_time": "2024-01-20T18:00:00Z",
  "sponsor": "string (optional)"
}
```

#### `GET /api/v1/access_control/vip-passes`
- **Description**: Get all VIP passes
- **Request Body**: None

#### `GET /api/v1/access_control/vip-passes/{id}`
- **Description**: Get a specific VIP pass by ID
- **Request Body**: None

#### `GET /api/v1/access_control/vip-passes/pass-number/{pass_number}`
- **Description**: Get VIP pass by pass number
- **Request Body**: None

#### `PUT /api/v1/access_control/vip-passes/{id}`
- **Description**: Update a VIP pass
- **Request Body**:
```json
{
  "first_name": "string (optional)",
  "last_name": "string (optional)",
  "contact": "string (optional)",
  "photo": "string (optional, base64 encoded image)",
  "access_level": "string (optional)",
  "area_access": ["Zone A", "Zone B"],
  "start_time": "2024-01-20T08:00:00Z",
  "end_time": "2024-01-20T18:00:00Z",
  "sponsor": "string (optional)"
}
```

#### `POST /api/v1/access_control/vip-passes/{id}/revoke`
- **Description**: Revoke a VIP pass
- **Request Body**: None

#### `POST /api/v1/access_control/vip-passes/{id}/activate`
- **Description**: Activate a VIP pass
- **Request Body**: None

#### `POST /api/v1/access_control/vip-passes/{id}/suspend`
- **Description**: Suspend a VIP pass
- **Request Body**:
```json
{
  "reason": "string (required)",
  "suspended_until": "2024-01-20T18:00:00Z"
}
```

#### `GET /api/v1/access_control/vip-passes/expired`
- **Description**: Get expired VIP passes
- **Request Body**: None

#### `GET /api/v1/access_control/vip-passes/active`
- **Description**: Get active VIP passes by access level
- **Request Body**: None

#### `POST /api/v1/access_control/vip-passes/{id}/report-lost`
- **Description**: Report a VIP pass as lost
- **Request Body**:
```json
{
  "reported_by": "string (required)",
  "notes": "string (optional)"
}
```

#### `POST /api/v1/access_control/vip-passes/{id}/reprint`
- **Description**: Request reprinting of a VIP pass
- **Request Body**: None

#### `POST /api/v1/access_control/vip-passes/{id}/mark-printed`
- **Description**: Mark a VIP pass as printed
- **Request Body**: None

---

## 3. Chat & Messaging

### Chat Endpoints (`/api/v1/chat`, Auth Required)

#### `GET /api/v1/chat/users`
- **Description**: Get list of all users available for chatting (excludes current user)
- **Request Body**: None
- **Response**: Returns array of chat users with id, name, user_name, avatar, and roles

#### `GET /api/v1/chat/conversations`
- **Description**: Get all conversations for the current user
- **Request Body**: None
- **Response**: Returns array of conversation summaries with unread counts and last messages

#### `POST /api/v1/chat/direct`
- **Description**: Create or get an existing direct conversation with another user
- **Request Body**:
```json
{
  "user_id": 123 (required - the ID of the user to chat with)
}
```
- **Response**: Returns conversation details with members

#### `POST /api/v1/chat/groups`
- **Description**: Create a new group conversation (Admin, Gideon, Unit Head only)
- **Request Body**:
```json
{
  "name": "string (required, 2-120 chars)",
  "user_ids": [1, 2, 3] (required - array of user IDs to add to group, minimum 1 user)
}
```
- **Response**: Returns created group conversation with members
- **Restrictions**: Only users with admin, gideon, or unit_head roles can create group chats

#### `GET /api/v1/chat/conversations/{conversation_id}/messages`
- **Description**: Get all messages in a conversation
- **URL Parameters**:
  - `conversation_id`: ID of the conversation (required)
- **Request Body**: None
- **Response**: Returns array of messages with sender information, sorted by creation time (ascending)
- **"Seen" fields (own messages only)**: each message the CALLER sent also carries `seen_count`, `seen_total` (other active members who have / the number of other active members), `seen_by` (`[{user_id, name, seen_at}]`, most recent first, at most 50) and `not_seen_by` (`[{user_id, name}]`, at most 50). Messages sent by other people carry none of these. A message is seen by a member when that member's `last_read_at` is at or after the message's `created_at`. See `CHAT_SEEN_CONTRACT.md`.

#### `POST /api/v1/chat/conversations/{conversation_id}/messages`
- **Description**: Send a message to a conversation
- **URL Parameters**:
  - `conversation_id`: ID of the conversation (required)
- **Request Body**:
```json
{
  "message": "string (required, 1-5000 chars)"
}
```
- **Response**: Returns created message with sender information
- **Note**: Automatically broadcasts to all WebSocket connections for that conversation

#### `POST /api/v1/chat/conversations/{conversation_id}/read`
- **Description**: Mark a conversation as read (moves last_read_at forward to the server's current time; it never moves backward and never into the future). When this really moves the caller's read time past messages from others, a `conversation_read` WebSocket event is sent to the OTHER people connected to that conversation (never to the caller).
- **URL Parameters**:
  - `conversation_id`: ID of the conversation (required)
- **Request Body**: None
- **Response**: Success message

#### `DELETE /api/v1/chat/conversations/{conversation_id}`
- **Description**: Delete a chat from the caller's OWN list only (sets `cleared_at` on their membership). Nobody else's copy changes and no message is erased. The chat reappears for the caller only when someone sends a newer message, and then only messages from after the deletion are returned by `GET .../messages`.
- **URL Parameters**:
  - `conversation_id`: ID of the conversation (required; caller must be a member)
- **Request Body**: None
- **Response**: Success message ("Chat deleted from your list")

### WebSocket (`/api/v1/chat/ws`, Auth Required)

#### `GET /api/v1/chat/ws`
- **Description**: Establish WebSocket connection for real-time chat
- **Query Parameters**:
  - `conversation_id`: ID of the conversation to connect to (required)
- **Message Types Received**:
  - `new_message`: New message sent to the conversation
  - `typing_indicator`: User typing status in the conversation
  - `user_online_status`: User online/offline status
  - `conversation_read`: Someone else has now read the conversation up to `read_at` ("seen" ticks): `{type, conversation_id, user_id, name, read_at, timestamp}`. Never sent to the reader; clients that do not know this type ignore it.
  - `pong`: Heartbeat response

- **Message Types Sent**:
  - `message`: Send a message (note: messages should also be sent via HTTP POST for reliability)
  - `typing`: Send typing indicator
  - `ping`: Heartbeat to keep connection alive

- **Example Messages**:
```json
{
  "type": "new_message",
  "conversation_id": 1,
  "data": {
    "id": 1,
    "conversation_id": 1,
    "sender_id": 2,
    "sender": {
      "id": 2,
      "name": "John Doe",
      "user_name": "johndoe",
      "avatar": "https://..."
    },
    "message": "Hello!",
    "created_at": "2026-04-23T10:00:00Z"
  }
}
```

### Direct Messages (Legacy API)
}
```

#### `DELETE /api/v1/messages/message/{message_id}`
- **Description**: Delete a direct message
- **Request Body**: None

#### `GET /api/v1/messages/conversation/{conversation_id}/search`
- **Description**: Search messages in a conversation
- **Request Body**: None

#### `POST /api/v1/messages/conversation/{conversation_id}/read`
- **Description**: Mark conversation as read
- **Request Body**: None

#### `POST /api/v1/messages/conversation/{conversation_id}/block`
- **Description**: Toggle block on a conversation
- **Request Body**: None

### WebSocket (Direct Messages)

#### `WS /ws/direct-message`
- **Description**: WebSocket endpoint for real-time direct messaging
- **Request Body**: WebSocket connection

---

## 4. Parking (`/api/v1/parking`, Auth Required)

### Traffic Parking

#### `POST /api/v1/parking/traffic`
- **Description**: Record traffic parking entry
- **Request Body**:
```json
{
  "plate_number": "string (required, e.g., 'ABC-123')",
  "vehicle_type": "string (required, e.g., 'car', 'truck', 'motorcycle')",
  "zone_id": 1,
  "entry_time": "2024-01-20T10:00:00Z",
  "notes": "string (optional)"
}
```

#### `GET /api/v1/parking/zone/traffic`
- **Description**: Get traffic parking data by zone
- **Request Body**: None

### Access Parking

#### `POST /api/v1/parking/access`
- **Description**: Record access-controlled parking entry
- **Request Body**:
```json
{
  "plate_number": "string (required, e.g., 'ABC-123')",
  "badge_number": "string (required)",
  "zone_id": 1,
  "entry_time": "2024-01-20T10:00:00Z"
}
```

#### `GET /api/v1/parking/zone/access`
- **Description**: Get access parking data by zone
- **Request Body**: None

### General Parking Operations

#### `GET /api/v1/parking/current`
- **Description**: Get currently parked vehicles
- **Request Body**: None

#### `GET /api/v1/parking/range`
- **Description**: Get parking data by date range
- **Request Body**: None

#### `GET /api/v1/parking/summary`
- **Description**: Get parking summary statistics
- **Request Body**: None

#### `GET /api/v1/parking/{id}`
- **Description**: Get parking entry by ID
- **Request Body**: None

#### `PATCH /api/v1/parking/{id}/status`
- **Description**: Update parking status
- **Request Body**:
```json
{
  "status": "string (required, e.g., 'active', 'completed', 'expired')",
  "exit_time": "2024-01-20T14:00:00Z"
}
```

---

## 5. Traffic Control & Vehicles (`/api/v1/traffic_control`, Auth Required)

### Vehicle Plate Check

#### `GET /api/v1/traffic_control/plate/{number}`
- **Description**: Check vehicle by number plate
- **Request Body**: None

### Vehicle Management

#### `POST /api/v1/traffic_control/vehicles`
- **Description**: Create a new vehicle record
- **Request Body**:
```json
{
  "plate_number": "string (required, e.g., 'ABC-123')",
  "vehicle_type": "string (required, e.g., 'car', 'truck', 'motorcycle')",
  "make": "string (optional, e.g., 'Toyota')",
  "model": "string (optional, e.g., 'Camry')",
  "color": "string (optional, e.g., 'Black')",
  "owner_name": "string (optional)",
  "owner_contact": "string (optional)",
  "notes": "string (optional)"
}
```

#### `GET /api/v1/traffic_control/vehicles`
- **Description**: Get all vehicles
- **Request Body**: None

#### `PATCH /api/v1/traffic_control/vehicles/{vehicle_id}/owner`
- **Description**: Update vehicle owner
- **Request Body**:
```json
{
  "owner_name": "string (required)",
  "owner_contact": "string (required)"
}
```

### Vehicle Activity

#### `POST /api/v1/traffic_control/vehicles/{vehicle_id}/activity`
- **Description**: Record vehicle activity
- **Request Body**:
```json
{
  "activity_type": "string (required, e.g., 'entry', 'exit', 'violation')",
  "location": "string (required)",
  "timestamp": "2024-01-20T10:00:00Z",
  "notes": "string (optional)"
}
```

#### `GET /api/v1/traffic_control/vehicles/{vehicle_id}/activity/statistics`
- **Description**: Get vehicle activity statistics
- **Request Body**: None

#### `GET /api/v1/traffic_control/vehicles/{vehicle_id}/activity/history`
- **Description**: Get vehicle activity history
- **Request Body**: None

### Parking Zones

#### `POST /api/v1/traffic_control/parking_zones`
- **Description**: Create a parking zone
- **Request Body**:
```json
{
  "name": "string (required, 1-100 chars)",
  "description": "string (optional)",
  "total_capacity": 100,
  "zone_type": "string (required, e.g., 'traffic', 'access_control')",
  "is_open": true
}
```

#### `GET /api/v1/traffic_control/parking_zones`
- **Description**: Get all parking zones
- **Request Body**: None

#### `GET /api/v1/traffic_control/parking_zones/{zone_id}/capacity`
- **Description**: Get zone capacity
- **Request Body**: None

#### `PATCH /api/v1/traffic_control/parking_zones/{zone_id}/capacity`
- **Description**: Update zone capacity
- **Request Body**:
```json
{
  "total_capacity": 150
}
```

#### `PATCH /api/v1/traffic_control/parking_zones/{zone_id}/open`
- **Description**: Set zone open/closed status
- **Request Body**:
```json
{
  "is_open": false
}
```

### Vehicle Assignment

#### `POST /api/v1/traffic_control/assignments`
- **Description**: Create a vehicle assignment
- **Request Body**:
```json
{
  "vehicle_id": 123,
  "zone_id": 1,
  "assignment_type": "string (required, e.g., 'parking', 'access')",
  "start_time": "2024-01-20T08:00:00Z",
  "end_time": "2024-01-20T18:00:00Z"
}
```

#### `PUT /api/v1/traffic_control/assignments/{id}`
- **Description**: Mark assignment as exited
- **Request Body**: None

---

## 6. Lost Pass Request (`/api/v1/lost-pass-request`, Auth Required)

### General Lost Pass Routes

#### `POST /api/v1/lost-pass-request`
- **Description**: Create a new lost pass request
- **Request Body**:
```json
{
  "pass_type": "string (required, e.g., 'badge', 'vip_pass')",
  "pass_number": "string (required)",
  "lost_date": "2024-01-20T10:00:00Z",
  "lost_location": "string (optional)",
  "description": "string (optional)",
  "contact_info": "string (required)"
}
```

#### `GET /api/v1/lost-pass-request`
- **Description**: List all lost pass requests (with filters: status, pass_type, pass_number, page, limit)
- **Request Body**: None

#### `GET /api/v1/lost-pass-request/my-requests`
- **Description**: Get user's own lost pass requests
- **Request Body**: None

#### `GET /api/v1/lost-pass-request/{id}`
- **Description**: Get a specific lost pass request
- **Request Body**: None

### Gideon/Unit Head Routes (Admin/Gideon/Unit Head Auth Required)

#### `POST /api/v1/lost-pass-request/{id}/approve`
- **Description**: Approve a lost pass request
- **Request Body**:
```json
{
  "notes": "string (optional)"
}
```

#### `POST /api/v1/lost-pass-request/{id}/reject`
- **Description**: Reject a lost pass request
- **Request Body**:
```json
{
  "reason": "string (required)"
}
```

#### `POST /api/v1/lost-pass-request/{id}/resolve`
- **Description**: Resolve a lost pass request
- **Request Body**:
```json
{
  "resolution_notes": "string (optional)",
  "replacement_pass_number": "string (optional)"
}
```

---

## 7. Incidents (`/api/v1/incident`, Auth Required)

#### `POST /api/v1/incident`
- **Description**: Create a new incident report
- **Request Body**:
```json
{
  "type": "string (required, e.g., 'Security breach', 'Medical emergency')",
  "description": "string (required)",
  "severity": "string (required, e.g., 'minor', 'moderate', 'critical')",
  "incident_location": {
    "longitude": -74.006,
    "latitude": 40.7128,
    "address": "string (required)",
    "region": "string (required)"
  },
  "media_urls": "string (optional, photo/video/audio URLs)",
  "assigned_to": 123
}
```

#### `GET /api/v1/incident`
- **Description**: Get user's incidents
- **Request Body**: None

#### `GET /api/v1/incident/{user_id}`
- **Description**: Get incidents by user ID
- **Request Body**: None

#### `PUT /api/v1/incident/status/{incident_id}`
- **Description**: Update incident status
- **Request Body**:
```json
{
  "status": "string (required, e.g., 'Open', 'In Progress', 'Resolved', 'Closed')",
  "time_resolved": "2024-01-20T14:00:00Z"
}
```

#### `PUT /api/v1/incident/details/{incident_id}`
- **Description**: Update incident details
- **Request Body**:
```json
{
  "action_taken": "string (optional)",
  "name_of_responder": "string (optional)",
  "outcome": "string (optional)",
  "description": "string (optional)"
}
```

---

## 7b. QRF Operations (`/api/v1/qrf`, Auth Required)

### QRF Incident Management

#### `GET /api/v1/qrf/incidents/assigned`
- **Description**: Get incidents assigned to the current QRF user
- **Request Body**: None
- **Response**: Returns list of assigned incidents with QRF status

#### `GET /api/v1/qrf/incidents/closed-today`
- **Description**: Get incidents closed today with response duration
- **Request Body**: None
- **Response**: Returns list of closed incidents with response time

#### `POST /api/v1/qrf/incident/{incident_id}/accept`
- **Description**: Accept an incident
- **Request Body**: None

#### `POST /api/v1/qrf/incident/{incident_id}/enroute`
- **Description**: Mark incident as en route
- **Request Body**: None

#### `POST /api/v1/qrf/incident/{incident_id}/onscene`
- **Description**: Mark incident as on scene
- **Request Body**: None

#### `POST /api/v1/qrf/incident/{incident_id}/close`
- **Description**: Close an incident with resolution details
- **Request Body**:
```json
{
  "resolution_type": "string (required, e.g., 'Resolved', 'Transferred', 'False Alarm')",
  "notes": "string (optional)",
  "action_taken": "string (optional)",
  "outcome": "string (optional)"
}
```

#### `POST /api/v1/qrf/incident/{incident_id}/note`
- **Description**: Add a note to an incident
- **Request Body**:
```json
{
  "note": "string (required)"
}
```

#### `POST /api/v1/qrf/incident/{incident_id}/media`
- **Description**: Attach media (photo/video) to an incident
- **Request Body**:
```json
{
  "media_base64": "string (required, base64 encoded)",
  "media_type": "string (required, e.g., 'image', 'video')"
}
```

---

## 8. Operations (`/api/v1/operations`, Admin Auth Required)

### Operation Management

#### `POST /api/v1/operations/zone/create`
- **Description**: Create an operation zone
- **Request Body**:
```json
{
  "name": "string (required, 1-100 chars, unique)",
  "zone": "string (required, unique)",
  "longitude": -74.006,
  "latitude": 40.7128,
  "address": "string (required)"
}
```

#### `GET /api/v1/operations/zone`
- **Description**: Get all operation zones
- **Request Body**: None

#### `PUT /api/v1/operations/zone/{zone_id}`
- **Description**: Restrict/unrestrict an operation zone
- **Request Body**:
```json
{
  "is_restricted": true
}
```

#### `POST /api/v1/operations`
- **Description**: Create a new operation
- **Request Body**:
```json
{
  "name": "string (required, 1-100 chars, unique)",
  "venue": "string (required)",
  "event_date": "string (required)",
  "operational_zone_id": 1
}
```

#### `PATCH /api/v1/operations`
- **Description**: Attach operation to user
- **Request Body**:
```json
{
  "user_id": 123,
  "operation_id": 1
}
```

#### `GET /api/v1/operations`
- **Description**: Get all operations
- **Request Body**: None

### Gideon-Specific Operations (Admin/Gideon/Unit Head Auth Required)

#### `GET /api/v1/gideon/operations`
- **Description**: Get all operations by Gideon ID
- **Request Body**: None

#### `GET /api/v1/gideon/operations/{operation_id}`
- **Description**: Get specific operation by Gideon ID and operation ID
- **Request Body**: None

#### `PATCH /api/v1/gideon/operations/{operation_id}`
- **Description**: Add operation event summary
- **Request Body**:
```json
{
  "event_summary": {
    "key": "value",
    "notes": "Event summary details"
  }
}
```

---

## 9. Units & Sub-Units (`/api/v1/units`, Auth Required)

### Unit Management

#### `GET /api/v1/units`
- **Description**: Get all units
- **Request Body**: None

#### `POST /api/v1/units`
- **Description**: Create a new unit
- **Request Body**:
```json
{
  "name": "string (required, 1-100 chars, unique)",
  "description": "string (required)",
  "unit_head_id": 123
}
```

#### `PUT /api/v1/units`
- **Description**: Edit a unit
- **Request Body**:
```json
{
  "id": 1,
  "name": "string (optional)",
  "description": "string (optional)",
  "status": "string (optional, e.g., 'active', 'inactive')"
}
```

#### `DELETE /api/v1/units/{id}`
- **Description**: Delete a unit
- **Request Body**: None

#### `GET /api/v1/units/user/{id}`
- **Description**: Get users in a unit
- **Request Body**: None

### Sub-Unit Management

#### `GET /api/v1/units/subunits`
- **Description**: Get all sub-units
- **Request Body**: None

#### `POST /api/v1/units/subunits`
- **Description**: Create a new sub-unit
- **Request Body**:
```json
{
  "name": "string (required, 1-100 chars, unique)",
  "description": "string (required)",
  "unit_id": 1
}
```

#### `PUT /api/v1/units/subunits`
- **Description**: Edit a sub-unit
- **Request Body**:
```json
{
  "id": 1,
  "name": "string (optional)",
  "description": "string (optional)",
  "status": "string (optional, e.g., 'active', 'inactive')"
}
```

#### `DELETE /api/v1/units/subunits/{id}`
- **Description**: Delete a sub-unit
- **Request Body**: None

#### `GET /api/v1/units/user/sub/{id}`
- **Description**: Get users in a sub-unit
- **Request Body**: None

### Unit Assignment

#### `POST /api/v1/units/assign-head`
- **Description**: Assign a unit head
- **Request Body**:
```json
{
  "unit_id": 1,
  "user_id": 123
}
```

#### `DELETE /api/v1/units/remove-head/{unitId}`
- **Description**: Remove unit head from a unit
- **Request Body**: None

#### `PATCH /api/v1/units`
- **Description**: Attach units to user
- **Request Body**:
```json
{
  "user_id": 123,
  "units": [1, 2, 3]
}
```

#### `PATCH /api/v1/units/subunits`
- **Description**: Attach sub-units to user
- **Request Body**:
```json
{
  "user_id": 123,
  "sub_units": [1, 2, 3]
}
```

#### `DELETE /api/v1/units/user/{userId}/{unitId}`
- **Description**: Remove a user from a unit
- **Request Body**: None

#### `DELETE /api/v1/units/subunit-user/{userId}/{subUnitId}`
- **Description**: Remove a user from a sub-unit
- **Request Body**: None

---

## 10. Blacklist Management (`/api/v1/blacklist`, Admin/Gideon/Monitoring Auth Required)

#### `POST /api/v1/blacklist`
- **Description**: Add person/entity to blacklist
- **Request Body**:
```json
{
  "name": "string (required, 1-200 chars)",
  "identification": "string (optional, ID/passport number)",
  "reason": "string (required)",
  "contact": "string (optional)",
  "photo": "string (optional, base64 encoded image)",
  "blacklist_type": "string (required, e.g., 'person', 'vehicle', 'company')",
  "notes": "string (optional)"
}
```

#### `GET /api/v1/blacklist`
- **Description**: List all blacklisted entries
- **Request Body**: None

#### `GET /api/v1/blacklist/check`
- **Description**: Check if person/entity is blacklisted
- **Request Body**:
```json
{
  "name": "string (optional)",
  "identification": "string (optional)"
}
```

#### `PUT /api/v1/blacklist/{id}`
- **Description**: Update a blacklist entry
- **Request Body**:
```json
{
  "name": "string (optional)",
  "identification": "string (optional)",
  "reason": "string (optional)",
  "contact": "string (optional)",
  "photo": "string (optional)",
  "blacklist_type": "string (optional)",
  "notes": "string (optional)"
}
```

#### `GET /api/v1/blacklist/{id}/history`
- **Description**: Get incident history for a blacklist entry
- **Request Body**: None

#### `DELETE /api/v1/blacklist/{id}`
- **Description**: Remove entry from blacklist
- **Request Body**: None

---

## 11. Shifts (`/api/v1/shifts`, Admin/Gideon/Unit Head Auth Required)

#### `POST /api/v1/shifts`
- **Description**: Create a new shift
- **Request Body**:
```json
{
  "start_time": "2024-01-20T08:00:00Z",
  "end_time": "2024-01-20T16:00:00Z",
  "assigned_personnel_id": 123
}
```

#### `GET /api/v1/shifts`
- **Description**: Get all shifts
- **Request Body**: None

#### `PUT /api/v1/shifts/{shift_id}`
- **Description**: Modify shift time
- **Request Body**:
```json
{
  "start_time": "2024-01-20T09:00:00Z",
  "end_time": "2024-01-20T17:00:00Z"
}
```

#### `PATCH /api/v1/shifts/{shift_id}/assign`
- **Description**: Assign shift to personnel
- **Request Body**:
```json
{
  "assigned_personnel_id": 456
}
```

#### `PATCH /api/v1/shifts/{shift_id}/tag`
- **Description**: Add special duty tag to shift
- **Request Body**:
```json
{
  "special_duty_tag": "string (required, e.g., 'night', 'weekend', 'holiday')"
}
```

#### `GET /api/v1/shifts/user/{user_id}`
- **Description**: Get shifts for a specific user
- **Request Body**: None

---

## 12. Crowd Control (`/api/v1/crowd_control`, Auth Required)

#### `GET /api/v1/crowd_control`
- **Description**: Health check endpoint
- **Request Body**: None

---

## 13. Lost & Found (`/api/v1/lost_and_found`, Auth Required)

#### `POST /api/v1/lost_and_found`
- **Description**: Create a lost & found item entry
- **Request Body**:
```json
{
  "item_name": "string (required, 1-200 chars)",
  "description": "string (required)",
  "category": "string (required, e.g., 'electronics', 'clothing', 'documents')",
  "location_found": "string (required)",
  "date_found": "2024-01-20T10:00:00Z",
  "photo": "string (optional, base64 encoded image)",
  "found_by": "string (optional)",
  "notes": "string (optional)"
}
```

#### `GET /api/v1/lost_and_found`
- **Description**: List all lost & found items
- **Request Body**: None

#### `GET /api/v1/lost_and_found/{id}`
- **Description**: Get a specific lost & found item
- **Request Body**: None

#### `POST /api/v1/lost_and_found/{id}/claim`
- **Description**: Claim a lost & found item
- **Request Body**:
```json
{
  "claimant_name": "string (required)",
  "claimant_contact": "string (required)",
  "claimant_identification": "string (required, ID number)",
  "proof_description": "string (required, description to prove ownership)"
}
```

---

## 14. Performance & Analytics (`/api/v1/performance`, Auth Required)

### Member Performance

#### `GET /api/v1/performance/members/{id}`
- **Description**: Get performance metrics for a member
- **Request Body**: None

### Unit Performance

#### `GET /api/v1/performance/units/{id}`
- **Description**: Get performance metrics for a unit
- **Request Body**: None

#### `GET /api/v1/performance/units/{unit_id}/members/{member_id}`
- **Description**: Get user performance by unit
- **Request Body**: None

#### `GET /api/v1/performance/all-units`
- **Description**: Get performance metrics for all units
- **Request Body**: None

---

## 15. Training (`/api/v1/training` & `/api/v1/admin/training`)

### User Training Routes (`/api/v1/training`, Auth Required)

#### `GET /api/v1/training`
- **Description**: Get training sessions for the user
- **Request Body**: None

### Admin Training Routes (`/api/v1/admin/training`, Admin Auth Required)

#### `POST /api/v1/admin/training`
- **Description**: Create a new training session
- **Request Body**:
```json
{
  "title": "string (required, 1-200 chars)",
  "description": "string (optional)",
  "start_date": "2024-01-20T09:00:00Z",
  "end_date": "2024-01-22T17:00:00Z",
  "location": "string (optional)",
  "trainer": "string (optional)",
  "attendee_ids": [1, 2, 3],
  "training_type": "string (optional, e.g., 'security', 'first_aid', 'crowd_control')",
  "notes": "string (optional)"
}
```

#### `GET /api/v1/admin/training`
- **Description**: Get all training sessions
- **Request Body**: None

---

## 16. Workforce (`/api/v1/workforce`, Admin Auth Required)

### Workforce Management

#### `GET /api/v1/workforce`
- **Description**: Get all workforce entries
- **Request Body**: None

#### `POST /api/v1/workforce`
- **Description**: Create a new workforce entry
- **Request Body**:
```json
{
  "label": "string (required, 1-100 chars, unique)",
  "user_id": 123,
  "department_id": 1,
  "workforce_region_id": 1,
  "is_active": true
}
```

#### `PUT /api/v1/workforce/{id}`
- **Description**: Update a workforce entry
- **Request Body**:
```json
{
  "label": "string (optional)",
  "user_id": 456,
  "department_id": 2,
  "workforce_region_id": 2,
  "is_active": false
}
```

### Department Management

#### `GET /api/v1/workforce/department`
- **Description**: Get all departments
- **Request Body**: None

#### `POST /api/v1/workforce/department`
- **Description**: Create a new department
- **Request Body**:
```json
{
  "name": "string (required, 1-100 chars)",
  "expression": "string (required, 1-50 chars, unique)",
  "region_id": 1
}
```

#### `PUT /api/v1/workforce/department/{id}`
- **Description**: Update a department
- **Request Body**:
```json
{
  "name": "string (optional)",
  "expression": "string (optional)",
  "region_id": 2
}
```

### Region Management

#### `GET /api/v1/workforce/region`
- **Description**: Get all workforce regions
- **Request Body**: None

#### `POST /api/v1/workforce/region`
- **Description**: Create a new region
- **Request Body**:
```json
{
  "name": "string (required, 1-100 chars, unique)",
  "expression": "string (required, 1-50 chars, unique)"
}
```

#### `PUT /api/v1/workforce/region/{id}`
- **Description**: Update a region
- **Request Body**:
```json
{
  "name": "string (optional)",
  "expression": "string (optional)"
}
```

#### `GET /api/v1/workforce/region/{regionId}/departments`
- **Description**: Get departments by region
- **Request Body**: None

---

## 17. Broadcast (`/api/v1/broadcast`, Auth Required)

#### `POST /api/v1/broadcast`
- **Description**: Create a broadcast message
- **Request Body**:
```json
{
  "title": "string (required, 1-200 chars)",
  "message": "string (required)",
  "recipient_type": "string (required, e.g., 'all', 'unit', 'department', 'individual')",
  "recipient_ids": [1, 2, 3],
  "priority": "string (optional, e.g., 'low', 'medium', 'high')",
  "expires_at": "2024-01-25T00:00:00Z"
}
```

#### `GET /api/v1/broadcast`
- **Description**: Get broadcasts for the user
- **Request Body**: None

---

## 18. AI Assistance (`/api/v1/ai`, Auth Required)

#### `POST /api/v1/ai/query`
- **Description**: Process an AI query
- **Request Body**:
```json
{
  "query": "string (required)",
  "context": "string (optional, e.g., 'analytics', 'incidents', 'operations')",
  "parameters": {
    "key": "value"
  }
}
```

#### `GET /api/v1/ai/history`
- **Description**: Get AI query history
- **Request Body**: None

---

## 19. Transport (`/api/v1/transport`, Auth Required)

### Dashboard

#### `GET /api/v1/transport/dashboard/overview`
- **Description**: Get transport dashboard overview with program metrics
- **Request Body**: None

### Programs (Transport Lead Auth Required for write operations)

#### `POST /api/v1/transport/programs`
- **Description**: Create a transport program
- **Request Body**:
```json
{
  "name": "string (required, 1-200 chars)",
  "venue_name": "string (required)",
  "venue_address": "string (required)",
  "pickup_window": "string (required, e.g., '08:00-09:00')",
  "return_window": "string (required, e.g., '18:00-19:00')",
  "notes": "string (optional)",
  "program_date": "2024-01-20T10:00:00Z"
}
```

#### `GET /api/v1/transport/programs`
- **Description**: Get all transport programs
- **Request Body**: None

#### `GET /api/v1/transport/programs/{id}`
- **Description**: Get a specific program by ID
- **Request Body**: None

#### `PUT /api/v1/transport/programs/{id}`
- **Description**: Update a transport program
- **Request Body**:
```json
{
  "name": "string (optional)",
  "venue_name": "string (optional)",
  "venue_address": "string (optional)",
  "pickup_window": "string (optional)",
  "return_window": "string (optional)",
  "notes": "string (optional)",
  "program_date": "2024-01-20T10:00:00Z"
}
```

#### `PUT /api/v1/transport/programs/{id}/status`
- **Description**: Update program status
- **Request Body**:
```json
{
  "status": "string (required, one of: 'planned', 'pickup_active', 'return_active', 'closed')"
}
```

#### `DELETE /api/v1/transport/programs/{id}`
- **Description**: Delete a transport program
- **Request Body**: None

#### `GET /api/v1/transport/programs/{id}/overview`
- **Description**: Get program overview with metrics
- **Request Body**: None

#### `GET /api/v1/transport/programs/{program_id}/routes`
- **Description**: Get all routes for a specific program
- **Request Body**: None

### Routes

#### `POST /api/v1/transport/routes`
- **Description**: Create a new route (Transport Lead)
- **Request Body**:
```json
{
  "name": "string (required, 1-200 chars)",
  "program_id": 1,
  "meeting_point_address": "string (required)",
  "meeting_point_lat": 40.7128,
  "meeting_point_lng": -74.006,
  "pickup_time_window": "string (required, e.g., '08:00-09:00')",
  "expected_attendance": 50,
  "estimated_arrival": "string (optional, e.g., '09:30')",
  "notes": "string (optional)"
}
```

#### `GET /api/v1/transport/routes`
- **Description**: Get all routes
- **Request Body**: None

#### `GET /api/v1/transport/routes/{id}`
- **Description**: Get a specific route with details
- **Request Body**: None

#### `PUT /api/v1/transport/routes/{id}`
- **Description**: Update a route (Transport Lead)
- **Request Body**:
```json
{
  "name": "string (optional)",
  "meeting_point_address": "string (optional)",
  "meeting_point_lat": 40.7128,
  "meeting_point_lng": -74.006,
  "pickup_time_window": "string (optional)",
  "expected_attendance": 60,
  "estimated_arrival": "string (optional)",
  "notes": "string (optional)"
}
```

#### `PUT /api/v1/transport/routes/{id}/status`
- **Description**: Update route status (Transport Lead or Ops)
- **Request Body**:
```json
{
  "status": "string (required, one of: 'planned', 'active', 'pickup_done', 'return', 'completed')"
}
```

#### `DELETE /api/v1/transport/routes/{id}`
- **Description**: Delete a route (Transport Lead)
- **Request Body**: None

### Coordinators

#### `POST /api/v1/transport/routes/{route_id}/coordinators`
- **Description**: Assign a coordinator to a route (Transport Lead) Updated 2026-10-16: if the person holds the Coordinator role but is not on the program team yet, they are added to the team in the same step (Admin or Lead only; if the assignment fails the team row is taken back). Someone without the role is still refused. `POST /transport/routes/{route_id}/conductors` works the same way for Conductors.
- **Request Body**:
```json
{
  "coordinator_id": 123
}
```

#### `DELETE /api/v1/transport/routes/{route_id}/coordinators`
- **Description**: Remove coordinator from a route (Transport Lead)
- **Request Body**: None

#### `GET /api/v1/transport/coordinator/my-route`
- **Description**: Get coordinator's assigned route
- **Request Body**: None

#### `POST /api/v1/transport/coordinator/routes/{route_id}/data`
- **Description**: Submit coordinator data for a route
- **Request Body**:
```json
{
  "confirmed_live_count": 45,
  "route_status": "string (optional, e.g., 'on_track', 'delayed')",
  "issue_flags": "string (optional)",
  "notes": "string (optional)"
}
```

### Fleet/Vehicles

#### `POST /api/v1/transport/fleet/vehicles`
- **Description**: Create a vehicle (Transport Lead)
- **Request Body**:
```json
{
  "plate_number": "string (required, unique)",
  "vehicle_type": "string (required, e.g., 'bus', 'van', 'car')",
  "make": "string (optional, e.g., 'Toyota')",
  "model": "string (optional, e.g., 'Hiace')",
  "year": 2023,
  "color": "string (optional)",
  "capacity": 15,
  "driver_id": 123,
  "notes": "string (optional)"
}
```

#### `GET /api/v1/transport/fleet/vehicles`
- **Description**: Get all fleet vehicles
- **Request Body**: None

#### `GET /api/v1/transport/fleet/vehicles/{id}`
- **Description**: Get a specific vehicle
- **Request Body**: None

#### `PUT /api/v1/transport/fleet/vehicles/{id}`
- **Description**: Update a vehicle (Transport Lead)
- **Request Body**:
```json
{
  "plate_number": "string (optional)",
  "vehicle_type": "string (optional)",
  "make": "string (optional)",
  "model": "string (optional)",
  "year": 2024,
  "color": "string (optional)",
  "capacity": 20,
  "driver_id": 456,
  "notes": "string (optional)",
  "is_active": true
}
```

#### `DELETE /api/v1/transport/fleet/vehicles/{id}`
- **Description**: Delete a vehicle (Transport Lead)
- **Request Body**: None

#### `GET /api/v1/transport/fleet/vehicles/{id}/history`
- **Description**: Get vehicle assignment history
- **Request Body**: None

### Vehicle Assignments

#### `POST /api/v1/transport/vehicle-assignments`
- **Description**: Assign vehicle to route (Transport Lead)
- **Request Body**:
```json
{
  "route_id": 1,
  "vehicle_id": 2,
  "is_return_trip": false,
  "notes": "string (optional)"
}
```

#### `GET /api/v1/transport/routes/{route_id}/vehicles`
- **Description**: Get vehicle assignments by route
- **Request Body**: None

#### `PUT /api/v1/transport/vehicle-assignments/{id}/status`
- **Description**: Update vehicle assignment status (Transport Lead or Ops)
- **Request Body**:
```json
{
  "status": "string (required, one of: 'assigned', 'dispatched', 'arrived_pickup', 'loading', 'departed_pickup', 'arrived_venue', 'return_loading', 'return_departed', 'return_completed')",
  "notes": "string (optional)"
}
```

#### `DELETE /api/v1/transport/vehicle-assignments/{id}`
- **Description**: Remove vehicle assignment (Transport Lead)
- **Request Body**: None

### Alerts

#### `POST /api/v1/transport/alerts`
- **Description**: Create an alert
- **Request Body**:
```json
{
  "type": "string (required, one of: 'capacity_shortage', 'coordinator_inactive', 'vehicle_delay', 'route_issue', 'breakdown')",
  "severity": "string (required, one of: 'low', 'medium', 'high', 'critical')",
  "title": "string (required)",
  "description": "string (optional)",
  "route_id": 1,
  "vehicle_id": 2,
  "program_id": 1
}
```

#### `GET /api/v1/transport/alerts/program/{program_id}`
- **Description**: Get alerts by program
- **Request Body**: None

#### `GET /api/v1/transport/alerts/{id}`
- **Description**: Get a specific alert
- **Request Body**: None

#### `PUT /api/v1/transport/alerts/{id}/resolve`
- **Description**: Resolve an alert (Transport Lead)
- **Request Body**:
```json
{
  "resolution_notes": "string (required)"
}
```

#### `GET /api/v1/transport/alerts/program/{program_id}/active-count`
- **Description**: Get active alert count for a program
- **Request Body**: None

### Operations Logs

#### `GET /api/v1/transport/operations-log`
- **Description**: Get operations logs
- **Request Body**: None

### Shifts

#### `POST /api/v1/transport/shifts`
- **Description**: Create a transport shift (Transport Lead)
- **Request Body**:
```json
{
  "user_id": 123,
  "program_id": 1,
  "start_time": "2024-01-20T07:00:00Z",
  "end_time": "2024-01-20T20:00:00Z",
  "shift_type": "string (required, one of: 'pickup', 'return', 'full')",
  "notes": "string (optional)"
}
```

#### `GET /api/v1/transport/shifts/{id}`
- **Description**: Get a specific shift
- **Request Body**: None

#### `GET /api/v1/transport/shifts/program/{program_id}`
- **Description**: Get shifts by program
- **Request Body**: None

#### `GET /api/v1/transport/shifts/my-shifts`
- **Description**: Get current user's shifts
- **Request Body**: None

#### `PUT /api/v1/transport/shifts/{id}`
- **Description**: Update a shift (Transport Lead)
- **Request Body**:
```json
{
  "start_time": "2024-01-20T08:00:00Z",
  "end_time": "2024-01-20T21:00:00Z",
  "shift_type": "string (optional)",
  "notes": "string (optional)",
  "is_active": true
}
```

#### `POST /api/v1/transport/shifts/{id}/checkin`
- **Description**: Check in/out for shift
- **Request Body**:
```json
{
  "action": "string (required, one of: 'check_in', 'check_out')"
}
```

#### `DELETE /api/v1/transport/shifts/{id}`
- **Description**: Delete a shift (Transport Lead)
- **Request Body**: None

### Return Transport

#### `POST /api/v1/transport/return/routes/{route_id}/data`
- **Description**: Submit return transport data
- **Request Body**:
```json
{
  "return_expected_count": 45,
  "extra_riders_count": 5,
  "notes": "string (optional)"
}
```

#### `GET /api/v1/transport/return/routes/{route_id}`
- **Description**: Get return status for a route
- **Request Body**: None

#### `POST /api/v1/transport/return/assign-vehicle`
- **Description**: Assign return vehicle (Transport Lead)
- **Request Body**:
```json
{
  "return_transport_id": 1,
  "vehicle_id": 2
}
```

#### `PUT /api/v1/transport/return/assignments/{id}/status`
- **Description**: Update return vehicle status (Transport Lead or Ops)
- **Request Body**:
```json
{
  "status": "string (required, one of: 'return_loading', 'return_departed', 'return_completed')"
}
```

---

## 20. Geofencing (`/api/v1/geofencing`, Auth Required)

### Zone Management

#### `POST /api/v1/geofencing/zones`
- **Description**: Create a new geofence zone (Admin only)
- **Request Body**:
```json
{
  "name": "string (required, 1-100 chars)",
  "description": "string (optional)",
  "radius_meters": 100,
  "latitude": 40.7128,
  "longitude": -74.006,
  "address": "string (optional)",
  "is_active": true
}
```

#### `GET /api/v1/geofencing/zones`
- **Description**: Get all geofence zones
- **Request Body**: None

#### `GET /api/v1/geofencing/zones/active`
- **Description**: Get all active geofence zones
- **Request Body**: None

#### `GET /api/v1/geofencing/zones/{id}`
- **Description**: Get a specific geofence by ID
- **Request Body**: None

#### `PUT /api/v1/geofencing/zones/{id}`
- **Description**: Update a geofence zone
- **Request Body**:
```json
{
  "name": "string (optional)",
  "description": "string (optional)",
  "radius_meters": 150,
  "latitude": 40.7128,
  "longitude": -74.006,
  "address": "string (optional)",
  "is_active": false
}
```

#### `DELETE /api/v1/geofencing/zones/{id}`
- **Description**: Delete a geofence zone
- **Request Body**: None

### Location Checking

#### `POST /api/v1/geofencing/check`
- **Description**: Check which geofences a user's location is within
- **Request Body**:
```json
{
  "user_id": 123,
  "latitude": 40.7128,
  "longitude": -74.006
}
```

#### `POST /api/v1/geofencing/check-alerts`
- **Description**: Check user location and trigger entry/exit alerts
- **Request Body**:
```json
{
  "user_id": 123,
  "latitude": 40.7128,
  "longitude": -74.006
}
```

### Alert Management

#### `GET /api/v1/geofencing/alerts/geofence/{id}`
- **Description**: Get alerts for a specific geofence
- **Request Body**: None

#### `GET /api/v1/geofencing/alerts/user/{id}`
- **Description**: Get alerts for a specific user
- **Request Body**: None

#### `GET /api/v1/geofencing/alerts/unacknowledged`
- **Description**: Get all unacknowledged alerts
- **Request Body**: None

#### `PUT /api/v1/geofencing/alerts/{id}/acknowledge`
- **Description**: Acknowledge an alert
- **Request Body**: None

### User Status

#### `GET /api/v1/geofencing/zones/{id}/users`
- **Description**: Get users currently inside a geofence
- **Request Body**: None

#### `GET /api/v1/geofencing/zones/{id}/statuses`
- **Description**: Get all user statuses for a geofence
- **Request Body**: None

---

## 21. Rule Engine (`/api/v1/rules`, Admin/Gideon/Monitoring Auth Required)

### Triggers

#### `POST /api/v1/rules/triggers`
- **Description**: Create a new trigger
- **Request Body**:
```json
{
  "name": "string (required)",
  "description": "string (optional)",
  "event_type": "string (required)",
  "conditions": "string (required)",
  "actions": "string (required)",
  "is_active": true
}
```

#### `GET /api/v1/rules/triggers`
- **Description**: List all triggers
- **Request Body**: None

#### `PUT /api/v1/rules/triggers/{id}`
- **Description**: Update a trigger
- **Request Body**:
```json
{
  "name": "string (optional)",
  "description": "string (optional)",
  "event_type": "string (optional)",
  "conditions": "string (optional)",
  "actions": "string (optional)",
  "is_active": false
}
```

#### `GET /api/v1/rules/logs`
- **Description**: Get trigger execution logs
- **Request Body**: None

---

## 22. System Settings (`/api/v1/system`)

### Lockdown Management

#### `GET /api/v1/system/lockdown`
- **Description**: Get current lockdown status (Auth Required)
- **Request Body**: None

#### `POST /api/v1/system/lockdown`
- **Description**: Set lockdown status (Admin/Gideon/Unit Head Auth Required)
- **Request Body**:
```json
{
  "lockdown": true
}
```

---

## Authentication Middleware Overview

### Authentication Types Used in the Application:

1. **No Auth (Public)** - Accessible without authentication
   - User registration, login
   - View roles

2. **AuthMiddleware** - Standard user authentication required
   - Most general user operations
   - Access to user data and features
   - AI assistance queries

3. **AuthMiddlewareAdmin** - Admin authentication required
   - Administrative operations
   - User management
   - System configuration
   - Training management

4. **AuthMiddlewareAdminOrGideonOrUnitHead** - Admin, Gideon, or Unit Head authentication required
   - User management (some endpoints)
   - Shift management
   - Operations management
   - Lost pass request approval/rejection
   - System settings (lockdown)
   - Other-user endpoints

5. **AuthMiddlewareAdminOrGideonOrMonitoring** - Admin, Gideon, or Monitoring authentication required
   - Blacklist management
   - Rule Engine management

### Transport-Specific Roles:

- **Transport Lead** (transport_lead role OR admin OR gideon)
  - Create/Update/Delete programs, routes, vehicles
  - Assign coordinators
  - Manage shifts
  - Resolve alerts

- **Transport Coordinator** (transport_coordinator role OR transport_lead)
  - Get assigned route
  - Submit coordinator data
  - Submit return data

- **Transport Dispatcher** (transport_dispatcher role)
  - Update vehicle/route status only

---

## Summary Statistics

- **Total Endpoints**: 210+
- **Total Modules**: 22
- **Public Endpoints**: 3
- **Protected Endpoints**: 207+

---

## Notes

- All timestamps use ISO 8601 format (e.g., `2024-12-31T23:59:59Z`)
- All IDs use integer format
- Query parameters are supported for filtering and pagination where applicable
- Response format is JSON with standard success/error structure
- WebSocket connections are available for real-time messaging features
- Photos and media should be base64 encoded when uploading
- Required fields are marked explicitly in each request body

(End of file)

## Transport program staff (`/api/v1/transport`) - added 2026-10-06

A transport program is its own event (its `operation_id` is optional) with a staff list. Only Admin sees every program (M&E has no transport access at all since 2026-10-15: every `/api/v1/transport` route returns 403 "Unauthorized - Transport staff access required" for an M&E-only account); anyone else sees only programs they created or are staffed on (or, for older programs tied to an operation, are rostered on in a transport role). Every program-scoped or route-scoped call under `/api/v1/transport` (including by-id alert, vehicle-assignment and vehicle-request calls) returns 403 for people not on that program.

#### `GET /api/v1/transport/programs/{id}/staff`
Staff rows of the program: `user_id`, `name`, `username`, `role`, `program_id`. Anyone on the program.

#### `POST /api/v1/transport/programs/{id}/staff`
Body `{ "user_id": 12, "role": "transport_dispatcher" }`. Admin or Transport Lead on the program. The person must hold that transport role. A person may hold several transport roles on one program (one row per role); adding the same pair again does nothing.

#### `DELETE /api/v1/transport/programs/{id}/staff/{user_id}?role=transport_dispatcher`
Takes the person off the program. Without `role`, removes all their transport roles on it. Admin or Transport Lead on the program.

#### `GET /api/v1/transport/staff-pool?role=transport_conductor`
Accounts holding that transport role (for the add picker). Admin or Transport Lead.

#### `GET /api/v1/transport/programs/{id}/eligible-coordinators` and `.../eligible-conductors`
People on the program's staff list (plus the linked operation's roster) in that role - what the route pickers use. Replaces the operation-based pickers for the apps.

Updated 2026-10-16: each person now carries `"on_program": true` (already on the program team) or `false` (holds the role permanently but is not on the team yet). Program staff come first. Only an Admin or Transport Lead gets the `false` people; any other caller still gets only the program team. Old clients just see more people and can pick them.

Changed: `POST /api/v1/transport/programs` no longer requires `operation_id`; allowed for Admin or anyone holding Transport Lead. `GET /api/v1/transport/my-team` now returns one group per program (`program_id`, `program_name`), plus older roster-only groups with `program_id` 0. Admin can grant the four transport roles permanently through `PATCH /api/v1/admin/users/{user_id}/roles`.

### M&E / Admin team overview (Auth: Admin or M&E)

#### `GET /api/v1/incident/oversight-teams`
- **Description**: (2026-10-15: an M&E-only account, with no Admin and no Transport role, gets no transport_* team or member in `operation_groups`; Admin and anyone who also holds a Transport role see everything.) The M&E "My Team" overview. Returns `monitoring_team` (every active M&E account: user_id, name) and `operation_groups` (every team on every RUNNING operation: operation_id, operation_name, role, members with is_lead; the operation's Gideon appears as role `gideon`). Names only, read-only, no incidents.
- **Request Body**: None
- **Response**: `{ monitoring_team: [...], operation_groups: [...] }`

### Traffic parking zone status (Auth: Admin, Traffic Unit)

- `POST /api/v1/traffic_control/parking_zones/{zone_id}/count` body `{count, note?}`: the officers on the zone (or the Traffic Team Lead / Admin) set how many cars are parked now; reaching capacity marks it full automatically. A count ABOVE capacity is accepted (the capacity the lead set is never changed): the zone is marked full, shows `over_by`, and the Traffic Team Lead and Admin get a "Parking zone over capacity" alert (again each time the count rises while it is already over).
- `POST /api/v1/traffic_control/parking_zones/{zone_id}/full` body `{note?, route_to?: [zoneIds]}`: mark full; alerts all traffic officers, the traffic team lead, the Gideon of every running operation and Admin (not M&E) with the zones cars can go to (`route_to` or every other open zone with room).
- `POST /api/v1/traffic_control/parking_zones/{zone_id}/reopen` body `{note?}`: reopen a full zone (alerts the same people).
- `GET /api/v1/traffic_control/parking_zones/{zone_id}/history`: saved count / full / reopen updates, newest first (last 200).
- `GET /api/v1/traffic_control/parking_zones` now also returns `is_full`, `full_note`, `full_at`, `over_by` (cars beyond capacity, else absent) and `route_to_zones` ([{id, name, spaces_left}]) for full zones. Who sees which zones: an officer assigned to a zone sees ONLY that zone; a Traffic officer with no zone sees none; the Traffic Team Lead, Admin and anyone who is not a Traffic officer (e.g. Gideon) see every zone.


## KSF Guide (rule-based how-to helper, not AI) - added 2026-10-10

All routes need sign-in. What a person sees is decided on the server from who they are.

- `GET /api/v1/guide/me` - the greeting and the topics for this person: `{first_name, greeting, lines[], operations[{operation_id, name, role, role_label, is_lead, is_gideon, checked_in, checked_in_at, checked_out_at, team_leads[], team_size, team_checked_in}], topics[{id, title, category}]}`. A team lead's `team_checked_in` is a count only, never names.
- `GET /api/v1/guide/topics/{topic_id}` - one guide: `{id, title, category, intro?, steps[], tip?, route?, route_label?}`. A guide that is not for the caller's role answers 404.
- `GET /api/v1/guide/ask?q=...` - answers a typed question: `{answer?, answer_route?, topics[], not_found}`. Questions about the person ("Am I checked in?", "Who is my team lead?", "Which operation am I on?", "What is my role?", "How many in my team?") are answered from live data; other words are matched to guides by keywords.
- `POST /api/v1/guide/questions` body `{text, send_to?: "team_lead"|"admin"}` - saves a question the Guide could not answer, and optionally forwards it as a notification to the caller's team lead(s) or to Admin. Limit: 5 per person per hour. Answer: `{id, sent_to_people}`.
- `GET /api/v1/guide/questions?limit=` - Admin only: the saved questions with who asked, newest first.

Guides are written in `pkg/guide/usecase/catalog.go` and `catalog_oversight.go` (48 guides: everyone, team leads and overseers, Traffic, Access Control, Surveillance, Crowd Control, QRF, Gideon, Admin, M&E). Changing wording needs a backend deploy but no new phone app.
## KSF Assistant (Admin only, rule-based step-by-step helper, NOT AI) - added 2026-10-10
Does things for the Admin. Stateless: the app sends back the answers collected so far with every message; the server re-validates ALL of them at the confirm step, then calls the same usecases the normal screens use (same rules, notifications, audit).

- `POST /api/v1/assistant/message` (Admin token only; anyone else gets 403). Body `{flow, fields{}, answer?, choice?, confirm?}`. Start with `flow:""` (menu), or free text in `answer` (matched to an action by keywords; unknown text offers the menu). Answer: `{messages[], flow, fields{}, ask?{field,kind,prompt,options[],optional}, summary[], needs_confirm, done, menu[], secret?}`. `kind` is text, date, time, choice, person (type a name, then tap) or yesno; `choice:"-"` skips an optional question. `confirm:true` only acts when the server last showed a summary.
- Actions (always show a summary and wait for Yes): create an operation, assign a Gideon, put a person on a roster (optionally as team lead), add a user, reset a password, end / cancel / archive / reactivate an operation, ask everyone on an operation for a routine check. Look-ups: who has checked in, where is a person, routine-check issues today, how many people are on an operation.
- Never deletes anything: "delete an operation" is answered by offering to archive it. Temporary passwords are returned once in `secret` and never repeated. Each action writes an audit line "admin used the KSF Assistant: ...".

Code: `pkg/assistant/{model,usecase,api,init}` (flows in `usecase/flows.go`, engine in `usecase/engine.go`, tests in `usecase/engine_test.go`). Phone: `AssistantScreen.tsx`, route `/(app)/assistant`, card on the Admin home. Web: `AssistantPanel.tsx`, card on `AdminDashboard.tsx`.
## Delete an operation and everything under it - added 2026-10-10 (Admin only)
- `GET /api/v1/operations/{id}/purge-preview` - counts only, changes nothing: `{operation_id, operation_name, status, counts[{label,count}], total, detached_transport_programs}`.
- `DELETE /api/v1/operations/{id}/purge?confirm_name=<exact operation name>` (or JSON body `{confirm_name}`) - permanently deletes the operation and, in ONE transaction (all or nothing): its incident reports (+ their locations), check-ins/check-outs, routine check requests (+ targets) and routine checks, broadcast targets, chats (+ messages, members), shifts, and roster/team-lead rows. Wrong name = nothing deleted. Transport programs linked to it are KEPT and unlinked (operation_id set to NULL). Writes an audit line. Same Admin-only middleware as the rest of `/operations`.
- This is the only code that deletes incidents; the old `DELETE /operations/{id}` (soft, blocked by incidents) is no longer used by the web or phone Delete buttons. Code: `pkg/operations/usecase/purge.go`, tests `purge_test.go`. Web: `PurgeOperationDialog.tsx` (LiveOperations Delete button). Phone: Delete modal in `OperationsScreen.tsx`.
## Scheduled operations - added 2026-10-11
- An operation whose start (event date + start time, read in NIGERIAN time) is still in the future is created with status `scheduled` (new status; `operations.status` was converted from a MySQL enum to VARCHAR(20) by migration `20261011000001_operations_status_allow_scheduled`). A start already passed = `active` as before. Nothing of the running operation is open while scheduled: map, check-in, routine checks, zone counts, Gideon powers.
- A once-a-minute job (`cmd/scheduler.go`, `StartOperationStartScheduler`) turns due scheduled operations `active` (also once at server start), grants the Gideon role, and tells the roster + Gideon "Operation started". About an hour before, it sends them one "starts in about N minutes" reminder (column `start_reminder_sent`, reset when the start is edited).
- `PATCH /api/v1/operations/{id}/start-now` (Admin) - start a scheduled operation early. Error if it is not scheduled.
- Roster, team leads, Gideon assignment, edit, cancel, archive and delete all work on a scheduled operation. A Gideon of a scheduled operation gets the Gideon role at start; naming a Gideon who already commands a running operation, or a scheduled one on overlapping days, is refused. Reactivating a cancelled/archived operation whose start is still in the future returns it to `scheduled`.
- Check-in before the start is refused for people rostered on a scheduled operation: "... has not started yet. It starts <time>." The Guide greeting also tells them when it starts.
- The END time is unchanged (still read as UTC, one hour after the Nigerian clock): the owner chose not to move when running operations end.
## KSF Assistant: understands sentences, forgives typos, briefing - added 2026-10-11 (no AI; same endpoint)
`POST /api/v1/assistant/message` is unchanged; the Assistant just does more with what it is given.
- **Whole sentences.** When the first message names an action, the server also reads the rest of the sentence (`pkg/assistant/usecase/understand.go`): real people (by name or username), operations (by name), teams, the action word, dates ("tomorrow", "12 October", "friday", 2026-10-12), times ("9am to 5pm"), quoted/"called" names, venues, usernames, phones, notes, "as team lead". Every guess goes through the same validation as a typed or tapped answer; the reply says "I understood: ...", asks only what is missing, and still needs Yes before acting. An ambiguous name comes back as buttons.
- **Typos.** Words are matched with a typo allowance (one letter for 4-5 letter words, two for longer; words of 3 letters or fewer must be exact). Applies to action words, operation names, people, and a "did you mean" search when a typed name matches nobody. Team and action words only accept typos in words of 6+ letters, and the words of an operation name are never read as an action.
- **Briefing.** Opening the Assistant (first call, empty message) and the look-up "What needs my attention?" (`briefing`) return: scheduled operations in the next 7 days with no Gideon / no roster (and anything starting within 24 h), running operations with no Gideon, people on the roster not checked in today, operations due to end today, routine-check issues today, serious (high/critical) open incidents, questions staff asked the Guide in the last 7 days. Items that can be fixed come back as `menu` options that start the right action with the operation already chosen (`flow` + `fields`).
- Code: `understand.go`, `briefing.go`, tests `understand_test.go` / `engine_test.go`. Phone and web screens needed no change (they already show `messages` and `menu`).
### Assistant look-ups added 2026-10-11 (read-only; same `POST /api/v1/assistant/message`)
Seven more questions, each answerable from one sentence or from the menu (`pkg/assistant/usecase/lookups.go`): **incidents** ("incidents today", "incidents on Ops Michael this week", "which operation had the most incidents": counts by severity, status and operation, and the open ones; periods today / yesterday / last 7 days / last 30 days), **overdue-routine** (who on the roster has not sent a routine check today, with an "ask everyone" button), **team-leads** (Gideon and each team's lead per operation, flagging teams with no lead), **list-operations** (running / scheduled / ended / all, with Gideon and roster size), **checkins-by-team** (team by team, worst first), **person-info** ("tell me about Dante": account, roles, operations and teams, check-in today, last sign-in, with "where is" and "reset password" buttons) and **recent-activity** (the latest audit lines). A question the sentence does not mention takes its usual answer (all operations, today) instead of being asked. A username only counts as a match when it is a whole word.
### Assistant conversation memory (2026-10-11, no AI, same endpoint)
The Assistant remembers, per Admin, for 30 minutes (in the server's memory only, never written to the database; forgotten when the Assistant is opened afresh, i.e. the first call with an empty message): the last operation, person, team and period, and the last look-up with its answers (`pkg/assistant/usecase/memory.go`). It only fills an answer that is still missing, the answer goes through the normal checks, the reply says "From what we were just talking about: ...", and an action still shows its summary and waits for Yes. Works for: short follow-ups to the last look-up ("and traffic only?", "what about yesterday?", "this week"), pronouns ("ask them for a routine check", "reset his password", "where is he?"), and a question typed in the middle of an action (answered, then "Back to your question:" and the action carries on). With nothing remembered, a pronoun is asked about, not guessed. Roster look-ups (who has checked in, routine check overdue, check-ins by team) take an optional team filter that is never asked, only filled from a sentence or from memory.
### Assistant: checks before acting, four more actions, smarter Guide (2026-10-11, no AI)
- **Checks before you say Yes** (`pkg/assistant/usecase/warnings.go`): the summary now ends with lines starting "Warning:". They never block; they say what is worth knowing: a Gideon being replaced, a Gideon who already commands something (this will be refused), a person already on the roster or a team lead who will stop being lead, people still checked in or incidents still open when ending an operation, an empty roster, a routine check asked within the last 2 hours, an Admin account being reset, a phone number already on another account, a person with no phone registered for notifications, a very wide venue radius, a person who is not a Traffic Unit officer, an empty broadcast audience.
- **Four more actions** (`actions_more.go`), each: questions or one sentence, summary + warnings, Yes, same server function as the normal screen: `send-broadcast` (everyone / one operation's roster / one team / all team leads; text only, standard title when none given), `assign-zone-officer` (a traffic officer to a parking zone, replacing their earlier zone), `set-venue-pin` (latitude, longitude and radius typed or read from the sentence; keeps everything else about the operation), `add-to-teams` (one person on several teams of an operation at once; a sentence naming two or more teams switches add-roster to this).
- **Guide questions** (`pkg/guide/usecase`): matching now forgives typos ("chek in"), treats different words for the same thing alike ("make" = "create", "forgot" = "reset"), and when nothing matches well offers the nearest guides ("these guides may help") before saying it has none. `GET /api/v1/guide/ask` is unchanged.
### Command Analytics (Admin only) added 2026-10-11
`GET /api/v1/analytics/overview?period=today|yesterday|7d|30d|custom&from=YYYY-MM-DD&to=YYYY-MM-DD&operation_id=&role=` (`AuthMiddlewareAdmin`). One report: KPIs with the previous period for comparison, daily series, hourly check-ins, teams (with who is missing), operations, incidents (severity, response time, open list), routine checks, plain-language insights and filter options. Max range 92 days; all days are Nigerian time (WAT). Metric definitions are in `pkg/analytics/model/analytics.go`. Used by the web Daily Analytics page and the phone Daily Analytics screen.
### Secure check-in added 2026-10-11
`POST /api/v1/attendance/check-in` and `/check-out` now refuse (400, with a plain sentence, and log the attempt in `check_attempts`) when: the position is fake; GPS accuracy is worse than 100 m; the person is farther from the venue than its radius plus the phone's accuracy (allowance capped at 50 m); the request carries a `device_id` that is not the person's registered phone (`user_devices`, first secure check-in registers it); or `unlock_method` is not `biometric` / `pin`. New optional body fields: `accuracy_m`, `device_id`, `unlock_method`. Older app versions that send no `device_id` skip the phone/unlock checks but still get the location rule. Admin and M&E are exempt. `POST /api/v1/attendance/devices/{userId}/reset` (Admin only, audited) clears a person's registered phone. `GET /api/v1/analytics/overview` now also returns `refused` (turned-away attempts).
### KSF Assistant for every role added 2026-10-12
`POST /api/v1/assistant/message` is now open to anyone signed in (was Admin only). Each flow carries a `Who` rule (empty = Admin only), checked on every message and again before an action runs; the choices offered are limited to the asker's own operations (the server stamps `actor_id` into the answers each time and ignores any value the app sends). New for non-Admin roles: look-ups `my-day`, `my-hours`, `my-venue`, `my-team`, `why-refused`, `my-incidents`, `my-routine`, `team-checkins` (Gideon, team leads, M&E), `zone-status` (Traffic, Gideon, M&E); actions `send-routine-check`, `ask-team-routine` (team leads, Gideon), `ask-a-person-in-charge`. The opening message is per role and lists what needs attention (waiting routine-check requests, team check-ins, serious open incidents). Admin flows are unchanged and stay Admin only; typing an Admin sentence as a non-Admin gets 'I cannot do that one for your role'.
### Assistant for every role, second slice (2026-10-12)
Same `POST /api/v1/assistant/message`. New: action `message-my-people` (team leads message the members of the teams they lead, a Gideon messages the operation's roster; the people are worked out on the server and the app's own broadcast rules check again); look-up `vip-on-site` (Access Control, Gideon, M&E); Admin-only look-ups `what-people-asked` (questions the Guide could not answer) and `refused-checkins` (turned-away check-ins and who needs a phone reset). A sentence the Assistant has no flow for is handed to the Guide (`guideUsecase.Ask`): it names the guides found, or, when nothing matches, saves the question for the Admin and says so.
### Inventory (the Guardian) added 2026-10-12
New permanent account role `inventory` (title: Guardian), assigned by the Admin like M&E (`PATCH /admin/users/{id}/roles`; `IsAccountGrantableRole` now includes it). No money anywhere: no prices, costs or suppliers. Stock is never a stored number: every change is a row in the ledger (`inventory_moves`) with its effect on the store and on the holder; undo adds an opposite row.
Guardian/Admin tier (`AuthMiddlewareAdminOrInventory`), all under `/api/v1/inventory`: `GET /items?search=&category=` (typed search understands everyday words and typos), `POST /stock` (add stock; a new name needs `kind` counted or tracked), `PATCH /items/{id}`, `POST /items/{id}/writeoff`, `POST /items/{id}/count` (stock-take correction), `GET /items/{id}/history`, `POST /issue`, `POST /return`, `POST /lost`, `POST /moves/{id}/undo` (10 minutes, same person or Admin), `GET /holders`, `GET /attention`, `POST /requests/{id}/decide`, `GET|POST /kits`, `POST /kits/plan`, `POST /kits/issue`, `POST /need-rules`, `POST /collect-back/{operation_id}` (`chase` true messages holders and escalates overdue to team leads), `GET /forecast?name=`, `GET /patterns`, `GET /where?name=`, `POST /stock-take/compare` and `/apply`.
Open to any signed-in person (the usecase checks who): `POST /requests` and `GET /requests` (see the 2026-10-13 note below for who may ask; everyone except the Guardian and Admin sees only their own; `?mine=1` makes the Guardian and Admin see only their own too), `GET /operations/{id}/holdings` and `GET /readiness/{id}` (the operation's Gideon or the Guardian), `GET /pending` and `POST /handover/{move_id}/confirm` (the receiver confirms with `unlock_method` biometric or pin; only the person it was issued to).
Assistant: 17 flows for the Guardian (issue, return, add stock, write off, lost, undo, decide a request, kits, chase, stock-take, need rule, low stock, stock, where, who has, history, forecast, readiness, collect status, patterns), `inv-ask-equipment` and `inv-my-op-holds` for Gideon and team leads, `inv-my-equipment` for everyone. Typed sentences are read by `inventoryFirst` (so 'where is radio 14' is not the person look-up). The Admin's menu lists only two entry points (low stock, stock); the rest work when typed.
### Approving a request: optional "hand to the requester" (2026-10-16)
`POST /api/v1/inventory/requests/{id}/decide` body is now `{approve, note, hand_to_requester}`. `hand_to_requester` is an optional bool, default false, and is ignored on a refusal. Off: the available quantities are issued to the OPERATION as before; the requester is told "Approved. The items are with <operation>: 2 Vest, 1 Radio. The Guardian will hand them to people." On: the available quantities (never more than were issued; short items stay listed as "Still to come") are issued straight to the requester as a PERSON, with the operation id recorded on the move and one shared group id, so the operation does not also hold them, stock is counted once, `GET /pending` shows them to the requester ("Confirm your equipment") and one `POST /handover/{id}/confirm` covers the whole handover; the requester is told "Approved: ... Please open your home screen and confirm that you received your equipment." If the requester's account is switched off or deleted, the request is still approved to the operation and the message says the hand-over was not possible. Request view (`GET /requests`) gains `handed_to_requester` (bool, true when the approved items were given to the requester as a person; worked out from the ledger, no new column).

### Request equipment for field officers (2026-10-13)
Who may `POST /api/v1/inventory/requests` (`{operation_id, lines:[{name, quantity}], note}`): the Admin for any running or coming-up operation; otherwise a person who is that operation's Gideon, a team lead on it, or on its roster as Access Control, QRF, Crowd Control, Surveillance or Traffic. M&E, the Secretary and the Guardian cannot ask. Refusal text: "you can ask for equipment for an operation you are on. This one is not yours". Unchanged: operation must be active or scheduled, item names must exist in the store, quantity 1 to 100000, no money anywhere. The Guardian gets the real notification ("Equipment request"); the operation's Gideon and the requester's own team lead(s) get a quiet "Equipment asked for" note (nobody twice, never the requester, never the Guardian). The requester is notified when it is approved or refused.
New `GET /api/v1/inventory/request-options` (any signed-in person): `{operations:[{id,name,status}], items:["Vest","Radio"]}`: the running or coming-up operations the caller may ask for (all of them for the Admin, none for the Guardian) and the NAMES of active store items (no counts, codes or places). `GET /requests?mine=1` is the "My requests" list: each row has `status` (requested, issued, refused), `decision_note`, `lines`, `operation_name`. The Assistant flow `inv-ask-equipment` now follows the same rule.
2026-10-16: `POST /api/v1/inventory/requests/{id}/received` (open to any signed-in person, NOT narrowed by the acting role; optional body `{note}`, max 255 characters): the requester says the equipment approved to the OPERATION arrived. Only the person who made the request may call it (anyone else, including the Guardian and Admin: "only the person who asked can say it arrived"). Allowed only on an approved (`issued`, including partly approved) request that was not handed to the requester as a person. Refusals: still waiting "This request is still waiting for the Guardian."; refused "This request was refused, so there is nothing to receive."; handed as a person "This was handed to you. Confirm it on your home screen." (they use the fingerprint/PIN card); second tap "You already said you received it." Success: message "Thank you. The Guardian has been told.", the Guardian(s) get "<name> says the equipment for <operation> arrived." (plus the note), one audit line, and `received_at` / `received_note` are stored on `inventory_requests` (two new nullable columns, AutoMigrate, additive). The request view (`GET /requests`, decide result, this reply) gains `received` (bool) and `received_at`.

## Secretariat (the Secretary) - /api/v1/secretariat
Secretary + Admin tier: GET /brief, GET /people?q=, GET|POST /meetings, POST /meetings/check, POST /meetings/{id}/held, POST /meetings/{id}/cancel, POST /minutes (preview:true to preview), POST /minutes/{id}/withdraw, GET|POST /actions, POST /actions/{id}/reassign, POST /actions/{id}/withdraw, GET /templates, GET|POST /documents, GET|PATCH /documents/{id}, POST /documents/{id}/submit, POST /documents/{id}/approve (ADMIN only), POST /documents/{id}/return (ADMIN only), POST /documents/{id}/withdraw, GET|POST /notices, GET /notices/{id}/readers, POST /notices/{id}/remind, GET|POST /register, PATCH /register/{id}, POST /register/{id}/remind, POST /register/{id}/withdraw, POST /library, POST /library/{id}/revise, GET /operation-file/{id}.
Any signed-in person: GET /my/summary, GET /my/actions, GET /my/invitations, GET /my/notices, GET /my/letters, GET /my/letters/{id}, POST /my/letters/{id}/read, POST /actions/{id}/done, GET /meetings/{id} (if invited), POST /meetings/{id}/reply, POST /notices/{id}/read, GET /minutes, GET /minutes/{id} (only what they may open), GET /library, GET /library/{id}, GET /search?q=.
The Secretary answers to the Admin: letters are approved by the Admin only and overdue actions escalate to the Admin only (never a Gideon). Nothing is deleted: records are withdrawn with a reason.

Secretariat intelligence (added 2026-10-12): GET /secretariat/meetings/{id}/brief (Secretary/Admin: previous meeting's decisions and open items, who is coming/not answered, clashes, what invitees owe, related letters, a To-prepare list), POST /secretariat/meetings/{id}/remind-pending (remind only unanswered invitees), GET /secretariat/actions/behind (who is behind, late first), POST /secretariat/register/remind-waiting (remind holders of letters waiting for a reply), GET /secretariat/last-meeting?topic= (any signed-in person; only minutes they may open).

Secretariat ranking and threads (added 2026-10-12, Secretary/Admin): GET /secretariat/priorities (what matters most, ranked, with reasons; the Admin also sees operations with no Gideon, serious incidents, equipment requests), GET /secretariat/patterns (repeated delays), GET /secretariat/documents/{id}/brief (what to check before approving a letter), POST /secretariat/actions/{id}/depends {blocked_by_id} (one action waits for another; 0 clears; circles refused), GET|POST /secretariat/matters, GET /secretariat/matters/{id} (the timeline of everything about one subject), POST /secretariat/matters/{id}/link {kind,id} (id 0 on matter 0 unlinks), POST /secretariat/matters/{id}/close. The morning view (GET /secretariat/brief) now also carries priorities and patterns.

Secretariat operation picker (added 2026-10-15, Secretary only): GET /secretariat/operations?scope=running|all returns the light list `[{id, name, status, dates}]` for the "which operation?" choosers, in one query (no roster or check-in counts). The older GET /secretariat/attendance/operations still works unchanged.

M&E gets no transport data (owner decision 2026-10-15): an M&E-only account (M&E with no Admin and no Transport role) no longer sees reports of type `transport` in GET /incident (the Admin/M&E list), GET /incident/export, GET /incident/details/{id} (404), GET /incident/escalations, GET /incident/risk-patterns and an operation's incidents; transport staff alerts and emergencies (Broadcast field alerts from a Transport role) no longer reach M&E-only accounts. Admin and people who also hold a Transport role are unaffected.

Secretariat attendance (added 2026-10-12, Secretary/Admin): GET /secretariat/people/all?search=&limit= (the users: name, username, rank, account roles, teams; NO phone/email), GET /secretariat/people/{id}/attendance, GET /secretariat/attendance/operations?scope=running|all and GET /secretariat/attendance/operations/{id} (read from the real check-ins, never changed), GET|POST /secretariat/roll-calls (kind operation|meeting|other; an operation roll call is pre-filled from the roster and check-ins, a meeting one from the invitations; an open roll call for the same thing is reused), GET /secretariat/roll-calls/{id}, POST .../mark {user_ids,status,note}, .../mark-guest {name,status}, .../mark-all {status,only_unmarked}, .../remove {entry_id or user_id, reason} (only people added by hand; the person is WITHDRAWN with the reason, never deleted - see the removed list in the detail), .../close (unmarked become absent; a meeting's own present list is synced), .../reopen {reason}. Tables sec_roll_calls and sec_roll_call_entries. A meeting is not an operation.

Secretariat next batch (added 2026-10-13, Secretary/Admin): PATCH /secretariat/meetings/{id} {title?,venue?,agenda?,starts_at?,duration_minutes?,recurrence?,add_people_ids?,add_guests?,remove_people_ids?,remove_guests?,force?} edits a PLANNED meeting (a move or new place tells everyone still invited, resets their replies, re-arms the reminder, counts a reschedule; a clash returns 400 with the clash list unless force), POST /secretariat/register/{id}/photo {photo: data:image/(jpeg|png|webp);base64,...} (max 8 MB; stored via the shared uploader; a replaced photo's old address stays in the audit line), GET /secretariat/register/{id} (one entry, with photo_url), and the register list/detail now carry photo_url; POST /secretariat/register also accepts an optional photo. Roll-call detail JSON gains removed:[{entry_id,user_id,name,withdrawn_by,withdrawn_by_id,reason,removed_at,was_marked}]. Columns added: sec_meetings.reschedules, sec_register.photo_url, sec_roll_call_entries.removed_at/removed_by_id/removed_reason (the old unique index idx_sec_roll_user on sec_roll_call_entries is dropped at start-up). Details: SECRETARIAT_NEXT_CONTRACT.md.

Admin Insights (added 2026-10-12, ADMIN ONLY, checked on the server): GET /insights/metrics, POST /insights/chart {metric, period, group_by, type, forecast, compare, top_n, operation_id, from, to}, POST /insights/drivers (what drove a change), GET /insights/overview?period= (five default charts built in parallel, cached ~90 s). Shapes in INSIGHTS_CONTRACT.md. Metrics: check-ins, hours, attendance rate by operation, incidents, response time, routine checks, refused check-ins, operations created, new users, broadcasts, equipment movements. Statistics only (sums, averages, linear trend, weekday pattern, anomaly by standard deviation); forecasts are labelled estimates with a range and a confidence level; no AI. The Assistant response now carries optional charts[].

## Findings (the system watching on its own) - /api/v1/findings (added 2026-10-12, ADMIN ONLY, checked again inside every function)
The server looks for problems every 5 minutes (and once ~2 minutes after start-up) and tells every active Admin ONCE per problem (notification type `finding`, `reference_type` "finding", `reference_id` = the finding id). Nothing is deleted; rule-based, no AI. Tables `findings` and `job_runs` (new).
- `GET /findings?status=open|acknowledged|resolved|all&kind=&limit=` (default open + acknowledged, limit 50, max 200): `data` = `{findings:[...], count}`, most important first; each finding carries `score`, `score_reason` (e.g. "critical, open 5 h, not yet seen") and `open_hours`.
- `GET /findings/summary`: `{open, acknowledged, resolved, critical, warning, info, jobs:[{name, status ok|stale|failing|waiting, detail, last_finished_at, expected_every_seconds, fail_streak, runs, last_ok, last_error}], jobs_ok}` (critical/warning/info count open + acknowledged only).
- `GET /findings/{id}`; `POST /findings/{id}/acknowledge {note}` (stays acknowledged and quiet while the cause lasts, resolves itself when it is gone); `POST /findings/{id}/resolve {note}` (by hand; the next check may open it again if the cause is still there); `POST /findings/run` (runs every check now: `{detectors, seen, opened, reopened, updated, resolved, notified, escalated, failed_detectors, results[]}`). Acknowledge, resolve and run are audited (action "findings").

### Problem-check settings and the morning summary (added 2026-10-13, ADMIN ONLY; full shapes in FINDINGS_SETTINGS_CONTRACT.md)
New tables `finding_settings` (key/value: Key, Value, UpdatedByID, UpdatedAt) and `finding_digest_log` (Day, one row per day the summary was sent). These fixed paths are registered BEFORE `/findings/{id}`.
- `GET /findings/checks`: `{checks:[{kind, title, description, params:[{key,label,unit,default,min,max}], enabled, values:{param:number}, customised, open_count}], count}` (11 checks).
- `PUT /findings/checks/{kind}` body `{enabled?: bool, params?: {minutes_warning: 20}}`: turn a check off/on and/or change its limits (whole numbers within min/max; urgent limit not below the warning one). A turned-off check closes its open findings by itself (note "this check was turned off") and opens nothing new. Returns the new check. Audited ("changed the problem check ...").
- `POST /findings/checks/{kind}/reset`: back to the standard limits and switched on.
- `GET /findings/morning`: the day's picture `{date, greeting_time_of_day, problems:{total,critical,warning,info,top[3]}, starting_today:[{id,name,venue,start_time,status,gideon,roster_count,needs}], overdue:{equipment_holders,secretariat_actions,letters_waiting,routine_unanswered,lines}, yesterday:{incidents,critical_incidents,check_ins,refused_check_ins}, lines[]}` (read-only).
- `GET /findings/digest` -> `{enabled, hour, sent_today}`; `PUT /findings/digest` body `{enabled?, hour?}` (hour 4-12, Nigerian time, default 7). Once a day from that hour every active Admin gets one notification `type` "morning_summary", `reference_type` "morning_summary" (no reference id), title "Good morning: ...". Never sent twice in a day.
- Checks (kind): op_no_gideon, op_thin_roster, open_checkin_old, incident_unassigned, incident_stale, equipment_overdue, checkin_refusals, routine_unanswered, op_stuck, job_stale, no_push_token_admin. A critical finding nobody has looked at after 24 hours gets one escalation notification.


## Tutor (interactive step-by-step lessons on the real screens, not AI) - added 2026-10-13

All routes need sign-in. Full shapes in TUTOR_CONTRACT.md. Lessons are not shown to a role they are not meant for (404).

- `GET /api/v1/tutor/lessons` - lessons for the caller: `[{id, title, category, summary, minutes, status, steps_done, steps_total, recommended}]`.
- `GET /api/v1/tutor/lessons/{id}` - one lesson with `steps[]` and `questions[]` (no answers) and `progress`.
- `POST /api/v1/tutor/lessons/{id}/start` - start, resume or restart; pauses any other running lesson. Returns the active view.
- `GET /api/v1/tutor/active` - current step or quiz question `{lesson_id, title, step_index, steps_total, step, phase, question?, score, hint?}`; data empty when none.
- `POST /api/v1/tutor/active/advance` body `{action: next|back|skip|repeat|hint|tapped|arrived}`.
- `POST /api/v1/tutor/active/answer` body `{question, choice}` - `{correct, explanation, correct_choice, correct_text, finished, score}`.
- `POST /api/v1/tutor/active/stop` - pause, progress kept.
- `GET /api/v1/tutor/next` - `{suggested, offer_first_day, progress_line}`.
- `POST /api/v1/tutor/first-day/offered` and `POST /api/v1/tutor/first-day/dismiss`.
- `GET /api/v1/tutor/history` - the caller's own started lessons, newest activity first: `[{lesson_id, title, category, status in_progress|done, started_at, finished_at|null, steps_done, steps_total, quiz_correct, quiz_answered, minutes}]`. A restarted lesson is in_progress and keeps its last finished_at. The Assistant answers it as flow `tutor-history`.
- `GET /api/v1/tutor/summary` - Admin only (403 otherwise): per lesson done, in progress and names who finished; people who have not started.

### Inventory: the Hand-out desk (work from a person)
Guardian/Admin tier (`AuthMiddlewareAdminOrInventory`), under `/api/v1/inventory`. No money, nothing is ever deleted, no phone numbers, e-mail addresses or passwords are ever returned.
- `GET /people?search=&holding=1`: every active account (never a deleted one) as `{id, name, roles, holding, overdue, waiting_confirm, inactive?}`. `holding` counts things in their hands, `overdue` those past their return date, `waiting_confirm` those they have not confirmed. `holding=1` keeps only people holding something (overdue first). A switched-off account that still holds equipment stays in the list, marked `inactive`, so what it holds is never out of sight. At most 600 rows; a search narrows it.
- `GET /people/{id}`: the person's page: `holding` (one line per item and operation: `item_id, item_code, item_name, kind, quantity, operation_id, operation_name, since, due_at, overdue, confirmed, confirmed_at, confirm_method ("in_person" when the Guardian recorded it, else empty), recorded_by`), `earlier` (returned or lost, newest first, with condition and note), and the totals `holding_count, overdue_count, waiting_confirm`.
- `GET /handout-options`: what the hand-out form picks from: `items` (`name, kind, item_id` for counted, `in_store`, `codes` = the numbered single items that are in the store and in good order) and `operations` (running or coming up).
- `POST /people/{id}/handout` `{lines:[{item_id? | name?, quantity}], due_at?, operation_id?, note?, in_person?}`: hands several things to one person in ONE action: all lines or none (one bad line, such as "only 20 Vest in the store", writes nothing and says which line), one group id, one Undo takes it all back. Default: the person gets one notice and the lines show as waiting for their confirmation (unchanged confirm design). With `in_person: true` the Guardian vouches that they collected it from his hands: the lines are marked confirmed at once with method `in_person` (the Guardian who made the move is the confirmer), nothing is pending for the person, no notice is sent, and the audit line says the Guardian vouched. Only the Guardian or the Admin.
- `POST /people/{id}/return` `{lines:[{item_id, quantity, operation_id?}], condition?, note?}`: takes several things back from one person as one action (all or none, one Undo).
- `POST /issue` now also accepts `in_person` (same meaning, for a single item). `POST /return` and `POST /lost` accept an optional `operation_id` (which operation's line goes down when a person holds the same thing for two operations); a lost item is now tied to the operation it was issued for, so it disappears from the holder's line for that operation too.
Assistant (rule-based): `inv2-handout` (several things to one person, "Kemi collected 2 radios and a vest", "give radio 14 and radio 15 to John") and `inv2-takeback` (several things or everything back, "Kemi returned everything"). Saying collected / took / picked up / "in person" records it as collected in person; "give X to Y" keeps the confirm-by-receiver behaviour. One item still uses `inv-issue` / `inv-return` (a return with no number takes back all the person holds of it). "What is Kemi holding" answers through `inv-who-has`.


### Finance (the Faithful Steward) added 2026-10-13 (Stages 0-2, server only)
New permanent account role `finance` ("Finance (the Faithful Steward)"), given by the Admin in the normal role screen (`PATCH /admin/users/{id}/roles`, Admin Assistant, Add User, bulk import). **Only two people may hold it at once**: a third grant is refused with "Only two people can hold the Finance role. Take it from one of them first." (HTTP 400 on the role screen and Add User; per-row message in the bulk import).

Every route under `/api/v1/finance` is for **Finance holders only** (`AuthMiddlewareFinance`). The Admin and everyone else get HTTP 403 "Only the Finance role can see this." There is no Admin read access, no requests and no money in any notification text; the Finance audit trail is its own table and never enters the shared audit log. Money is whole kobo; the ledger is append-only (reversals only).

Routes: `GET /me`, `GET /dashboard`, `GET /audit`, `GET|PUT /settings`, `GET|POST /accounts`, `PATCH /accounts/{id}`, `GET|POST /categories`, `PATCH /categories/{id}`, `GET|POST /projects`, `PATCH /projects/{id}`, `POST /income`, `POST /payments`, `POST /payments/{id}/receipt`, `GET /receipts/missing`, `POST /transfers`, `POST /entries/{id}/reverse`, `GET /ledger`, `GET /reports/statement`, `GET /reports/by-category`, `GET /reports/audit-pack` (`format=csv` for a file), `GET /months`, `POST /months/{YYYY-MM}/close`, `GET|POST /budgets`, `PATCH /budgets/{id}`, `GET /budgets/{id}/changes`, `GET|POST /allocations`, `POST /allocations/{id}/received`, `GET /allocations/summary`.

Exact request and response bodies, enums, rules and error sentences: see `FINANCE_CONTRACT.md`.


### Finance stages 3-6 added 2026-10-14 (server only, not deployed)
All under `/api/v1/finance` (Finance holders only, everyone else 403) unless stated. Exact bodies, enums, rules and error sentences: `FINANCE_CONTRACT.md` ("Stages 3-6").

Advances: `POST /advances` (give cash to a person), `GET /advances?status=&person=&overdue=true`, `GET /advances/holdings`, `GET /advances/{id}`, `POST /advances/{id}/retire` (Steward reports for a person without the app), `POST /advances/{id}/accept-retirement`, `POST /advances/{id}/send-back`.
Reconciliation: `POST|GET /counts` (`dry_run` previews), `POST|GET /bank-checks`, `GET /months/{YYYY-MM}/checklist` (`POST /months/{m}/close` now also returns `warnings[]`).
Report for Koinonia Global: `GET /reports/church?month=|quarter=|year=` with `&format=json|csv|html`.
Private warnings: `GET /warnings?status=`, `POST /warnings/{id}/understood`, `POST /warnings/run` (once a minute), `GET /warning-settings`, `PUT /warning-settings/{check_key}`, `GET /summary`, `GET /forecast?category_id=|budget_id=`, `POST /can-afford`.

Fix 2026-10-14 (naira limits and people picker): `GET /api/v1/finance/settings/detail` (each setting with `unit`, `label`, `help`, bounds and `*_text` naira text), `PUT /api/v1/finance/settings` and `PUT /warning-settings/{check_key}` now also accept naira strings (`"100,000"`) for money limits (a JSON number still means kobo), `GET /warning-settings` params gained `unit`, `help`, `*_text`; `GET /api/v1/finance/people?q=&limit=&offset=` (Finance holders only; active people; `{id,name,role_labels}` only; max 50). See `FINANCE_CONTRACT.md` "Settings" and "People".

REMOVED 2026-10-15 (owner decision: advances are recorded by the Steward only): the `/api/v1/finance-me/*` routes (list my advances, confirm, report, own slip) no longer exist, so no Finance route is open to a person who is not a Finance holder. An advance is always recorded as handed over in person (open at once; the old `collected_in_person` field is accepted but ignored) and the person is told nothing. Advances left `waiting_confirm` are opened once at start-up.

Notifications: only a once-a-day private digest to the Finance holders (no advance notice or reminder goes to the person any more); none ever carries an amount. A background job (`cmd.StartFinanceScheduler`, every 30 minutes) runs the checks and the digest.

### Finance documents added 2026-10-14 (server only, not deployed)
Official PDFs: receipt (money received, `KSF-2026-0001`), payment voucher (`PV-2026-0001`) and advance slip (`AS-2026-0001`). All under `/api/v1/finance` (Finance holders only, everyone else 403) unless stated. Exact JSON, enums and error sentences: `FINANCE_CONTRACT.md` ("Documents").

- `GET /documents/{kind}/{id}` - preview (kind = receipt | voucher | advance; id = ledger line id, or advance id); changes nothing.
- `POST /documents/{kind}/{id}/issue` - records one issue (first = ORIGINAL, later = DUPLICATE - copy N; a reversed line prints CANCELLED); 201 with `pdf_url`.
- `GET /documents/{kind}/{id}/pdf?issue_id=N` - the PDF (A5, one page) of that issue.
- `GET /documents?kind=&q=&from=&to=&page=&limit=` - issued documents, one row per document with `copies`.
- (The person's own slip download, `/api/v1/finance-me/advances/{id}/slip.pdf`, was removed 2026-10-15; the Steward issues the advance slip from Documents.)
- Assistant (Finance holders only): `fin-doc`, `fin-doc-show`, `fin-doc-copies`. Guide topic `fin-documents`. Tables `fin_doc_numbers`, `fin_document_issues`.

### Operation Record added 2026-10-14 (server only, not deployed)
One place where the ADMIN browses everything that happened on one operation, with PDF and CSV export. All under `/api/v1/admin/operation-record` (`AuthMiddlewareAdmin`; everyone else 403). Read-only apart from one audit line per export (`opsrecord: exported <category> for <operation>`). Finance is never included. Exact JSON, kinds and error sentences: `OPERATION_RECORD_CONTRACT.md`.

- `GET /{op_id}/summary` - operation header, counts per category, first/last event, people total.
- `GET /{op_id}/{category}?from=&to=&person_id=&q=&severity=&status=&kind=&order=&page=&limit=` - category = timeline | incidents | routine_checks | attendance | activity; returns `{items,total,page,limit,filters_used}`.
- `GET /{op_id}/gps?person_id=&from=&to=&max_points=500` - location trails of people while checked in on the operation (down-sampled, distance from all points).
- `GET /{op_id}/export?category=all|timeline|incidents|routine_checks|attendance|activity|gps&format=csv|pdf&...filters` - file download (CSV with BOM, formula-safe; or A4 PDF).

### Check-in phone: Admin view and reset added 2026-10-14
- `GET /api/v1/attendance/devices/{user_id}` - Admin only (403 otherwise; 404 plain "Not found" for an unknown or inactive user). Returns `{user_id, name, registered, registered_at?}`. The phone's id is never returned; only the registration date is stored, and the app and the browser share this one slot.
- `POST /api/v1/attendance/devices/{user_id}/reset` - unchanged rules (Admin only, audited). The reply message is now plain: "Phone reset. <Name> can now check in from a new phone, which becomes their only phone." or, when there was nothing to clear (nothing is recorded), "<Name> has no registered phone, nothing to reset."
- Clients: web Edit User page (section "Check-in phone"), phone Users screen Edit User window, and the "Check-ins turned away" lists on web and phone.

---

## Secretariat and the Broadcast Hub (changed 2026-10-14)

- `/api/v1/secretariat/*` (meetings, minutes, actions, letters, notices, register, library edits, attendance, priorities, matters, operation file): **Secretary only** (`AuthMiddlewareSecretariat`). Anyone else, the Admin included, gets 403 `Only the Secretary can do that.` Details: SECRETARIAT_NEXT_CONTRACT.md.
- Open to every signed-in person (the Admin included), showing only what is addressed to them: `GET /api/v1/secretariat/my/summary` (now with `letters_unread`), `/my/actions`, `/my/invitations`, `/my/notices`, `/my/letters?unread=1&page&limit` (letters, memos and circulars sent to the caller), `/my/letters/{id}` (full text, marks read, 404 `That letter was not found.` if not addressed to the caller); `POST /api/v1/secretariat/my/letters/{id}/read`; `POST /api/v1/secretariat/actions/{id}/done`; `GET /api/v1/secretariat/meetings/{id}`; `POST /api/v1/secretariat/meetings/{id}/reply`; `POST /api/v1/secretariat/notices/{id}/read`; `GET /api/v1/secretariat/minutes`, `/minutes/{id}`, `/library`, `/library/{id}`, `/search`, `/last-meeting` (each shows only what the person is allowed to open).
- 2026-10-15 "Letters for me": a letter or memo can be delivered to people in KSF. `audience` on `POST|PATCH /api/v1/secretariat/documents` now accepts `""` (nobody), `all`, `role:<name>`, `operation:<id>` and `user:<id>[,<id>...]` (`"none"` on PATCH clears it); a confidential letter can only go to named people. On `POST .../documents/{id}/submit` each person (never the sender) gets a row in the new table `sec_document_recipients` and a notification `You have a letter: <subject>` (reference_type `sec_document`, no letter text). `POST /api/v1/secretariat/audience/preview` (Secretary only) body `{audience}` returns `{count, label, names}` for the confirm sentence. See SECRETARIAT_NEXT_CONTRACT.md, section "CHANGE 2026-10-15".
- `POST /api/v1/secretariat/documents/{id}/submit`: numbers, seals and sends at once (no approval). `POST .../approve` and `POST .../return` answer 410 `Letters no longer need approval.`
- `POST /api/v1/broadcast`: the Secretary (role `secretariat`) may send an ordinary text message to everyone (no targets) or to chosen roles; emergency, audio, a single person, an operation or team leads are refused (403). Receipts and recall only for her own broadcasts.

### Check-in is location-only again (2026-10-15; the device and reset-route parts below are superseded by the 2026-10-16 section at the end)
- `POST /api/v1/attendance/check-in` and `/check-out` now enforce only the location rule (inside the venue circle plus the phone's GPS accuracy, capped at 50 m; fake location and GPS worse than 100 m are refused; Admin and M&E exempt) plus the usual rules (running operation, roster, one check-in per operation). `device_id` and `unlock_method` in the body are ignored; no phone is registered or compared; `REQUIRE_SECURE_CHECKIN` is ignored. Refused attempts are still logged in `check_attempts`.
- `GET /api/v1/attendance/devices/{user_id}` and `POST /api/v1/attendance/devices/{user_id}/reset` now answer **410 Gone** with "Check-in no longer uses a registered phone." (kept so older apps do not crash). They change nothing.
- `GET /api/v1/analytics/overview` `refused` lists only location refusals (`outside_venue`, `weak_signal`, `mock_location`); old `wrong_phone` / `not_verified` rows are no longer listed.
- Assistant: the Admin "reset a check-in phone" action (`adm-reset-checkin-phone`) is removed.

### Bug-hunt server fixes (2026-10-15)
- Check-in / check-out: an operation with NO venue pin is refused for everyone except Admin and M&E with "This operation has no venue set. Ask your Admin to set the venue." (400, logged in `check_attempts` with reason `no_venue`). People on no running operation (Finance, Secretary, Inventory) are not held to a venue, as before. A request with no coordinates is still a 400 ("location is required").
- Findings: a 12th check `operation_no_venue` ("Operation without a venue"; no limits): any running (critical) or scheduled (warning) operation without a venue pin raises a finding on the Admin's Problems page; it clears by itself when a pin is set. `GET /findings/checks` now returns 12 checks. The check-in refusals check (`checkin_refusals`) counts `outside_venue`, `weak_signal` and `mock_location` only; old `wrong_phone` / `not_verified` rows and `no_venue` are not counted.
- Admin privacy: audit lines with action `secretariat` are never returned to the Admin (audit log feed, per-user history, failure count, dashboard activity count, Assistant "recent activity" and "audit" look-ups). They are still written (the Secretary's own trail).
- Secretariat: a confidential letter's notification is "You have a confidential letter" (no subject, no text); a confidential circular's is "You have a confidential notice" (no title, no text). Sending a document twice at once makes ONE number, ONE register line and ONE set of notices; the second call gets 400 "That document was already sent." An `audience` longer than 1000 characters is refused ("Too many named people for one letter. ..."). `GET /secretariat/my/letters` is paged before it is built and never loads the letter text for the count. `GET /secretariat/my/notices` no longer lists circulars (they are under letters) and `my/summary.unread_notices` skips circulars and withdrawn notices. A second Secretary cannot read, edit, send or withdraw another Secretary's confidential ("admin") draft (404-style "not found"). Minutes lists/search/last-meeting apply the visibility check before the 200 limit. The Secretary's Broadcast Hub refuses an unknown role name.
- The retired middleware `AuthMiddlewareAdminOrSecretariat` was removed (nothing used it).
- Finance: the one-time opening of old `waiting_confirm` advances now writes one Finance trail line per advance, sets `confirm_method = "migrated"` and `confirmed_at` to the day the advance was given.
- Operation record: the check-in "method" column reads "location" when blank.
- 2026-10-16 Secretariat: a circular's notification (and its "Please read" reminder) now has `reference_type` `sec_document` and `reference_id` = the DOCUMENT id, so a tap opens the letter in "Letters for me" (the Secretary keeps her own Letters screen). A plain notice sent without a document keeps `sec_notice` and the notice id. Titles and bodies are unchanged (a confidential circular still says "You have a confidential notice" with no text). Opening the letter (`GET /secretariat/my/letters/{id}`) marks both the letter and its notice read, so the "For you" card counts the circular once.
- 2026-10-16 Inventory: each item has a new column `renamed` (boolean, default false; AutoMigrate adds it, existing rows are false). `PATCH /inventory/items/{id}` with a changed `name` sets it to true (it stays true if renamed back). It is sent as `renamed` in every item row (`GET /items`, search, add stock, update) and as `item_renamed` next to `item_code`/`item_name` on moves, holders (`/holders`, attention `overdue`), the Hand-out desk person page (`holding` and `earlier`). A renamed item is always named "name (code)" when they differ, even if the code is the name plus a number ("Radio (Radio 3)").

### One-device check-in rule restored, without fingerprint (2026-10-16)
- `POST /api/v1/attendance/check-in` and `/check-out`: after the location rules pass (inside the venue circle plus the phone's GPS accuracy capped at 50 m; fake location and GPS worse than 100 m refused; Admin and M&E exempt), the **one-device rule** applies. The client sends `device_id` (an install id for the phone app, a browser id for the website; never shown). A person with no registered device gets the sent one registered (table `user_devices`, `registered_at`); a person who has one and sends a different `device_id` is refused with `This is not the phone you registered. Ask your Admin to reset your phone.` and the attempt is logged in `check_attempts` with reason `wrong_phone`. The phone app and the website share the ONE slot. A far-away first attempt is refused by the location rule first and does NOT register the device. A request with no `device_id` (a client that never sends one) is not blocked by the device rule (the location rules still apply). `unlock_method` is never read (no fingerprint, no PIN, no `REQUIRE_SECURE_CHECKIN`).
- `GET /api/v1/attendance/devices/{user_id}` (Admin only): `{user_id, name, registered, registered_at}`; never the device id. 403 for anyone else, 404 for an unknown or inactive person. Replaces the 410 answer.
- `POST /api/v1/attendance/devices/{user_id}/reset` (Admin only): clears the person's registered device so their next accepted check-in registers the new one; answers a plain sentence (`... has no registered phone, nothing to reset.` when there was none) and writes an audit line `admin reset the registered phone of <name>` when something was cleared.
- `GET /api/v1/analytics/overview` `refused` lists `wrong_phone` rows again (label "not their registered phone"); retired `not_verified` rows stay hidden. Findings `checkin_refusals` counts `wrong_phone` again ("tried a different phone").
- Assistant: the Admin action `adm-reset-checkin-phone` ("reset Mia's phone", "new phone for Mia") is back.

### Inventory: Fix count, purchase details, retire / bring back (2026-10-16)
All under `/api/v1/inventory`, Guardian/Admin tier (`AuthMiddlewareAdminOrInventory`). Nothing is ever deleted: every change is a ledger row, history and audit stay.
- `POST /items/{id}/set-count` body `{count, reason}`: Fix count. For a COUNTED item only: sets what is in the STORE to `count` (0 or more, up to 1,000,000) with one `adjust` ledger row (`store_delta = count - old`, the reason is the row's note). People's holdings are separate and are not checked. `reason` is required (at least 3 letters, trimmed to 240). A single tracked piece (a radio with a code) is refused with a plain sentence (it is fixed by take back / lost / write off); a retired item is refused. The same number again changes nothing (`move_id` absent). Answer `data` = `{message, old, new, move_id, item}`, message e.g. "Radio count changed from 3 to 50. Reason: counted again." Audit line written. Undo works for 10 minutes through the normal `POST /moves/{move_id}/undo`.
- `POST /stock` (Add stock) takes four new OPTIONAL purchase fields: `price_naira` (string, price of ONE item in naira, "1500", "1,500.50" or with the naira sign; whole naira or 2 decimals; more than 0), `supplier` (max 120), `invoice` (receipt or invoice number, max 60), `bought_on` (YYYY-MM-DD, default today in Nigerian time, not in the future). When any of price, supplier or invoice is given, one row per receive move is written to the NEW table `inventory_purchases` (AutoMigrate, additive; `unit_price_kobo` is whole kobo, nullable). A numbered (tracked) add of 5 radios writes 5 rows (one per radio). It is a note for records only: NOT linked to Finance, no ledger entry, no effect on any count. Bad values are refused before anything is added. Adding stock to a counted item that was retired is refused with "... was retired ... Bring it back first".
- `GET /items/{id}/purchases?limit=` (default 20, max 100): `[{id, move_id, bought_on, quantity, unit_price_kobo, total_kobo, supplier, invoice, added_by, created_at}]`, newest first; a purchase whose Add stock was undone is left out.
- `POST /items/{id}/retire` body `{reason, confirm_stock}`: RETIRE (the system's "delete"). Sets `active = false` so the item leaves the lists and pickers (items list, search, Assistant, request options); the item row, every move and every audit line stay. `reason` is required. Refused (400, plain sentence) while ANYONE still holds some of it (names who and how many), and while it is in a request line that is still waiting for a decision (a numbered piece only counts when it is the last one of its name). If the store still has some, the first call answers 409 `{success:false, data:{needs_confirm:true}, message:"This hides 40 Vest from the store (they stay in the history). Retire it?"}`; call again with `confirm_stock: true`. The hidden stock is taken off the books by one `adjust` row with note "Retired: <reason>" so reports do not count hidden things. That row cannot be undone with Undo (use restore).
- `POST /items/{id}/restore`: brings a retired item back on the lists and writes an `adjust` row "Brought back: ..." that puts back the number hidden at retire. A written-off numbered piece cannot be restored. A counted item may not come back while another active item has the same name.
- `GET /items/retired`: `[{...item, hidden, reason, retired_at, retired_by}]`, newest first (items retired and not brought back).
- `POST /moves/{id}/undo` now refuses a retire / bring-back row ("use Bring back (or Retire) instead").
- Assistant (Guardian/Admin only, rule-based, no AI): update the count by sentence ("update vests to 20", "update radio 001 to 50", "set vest count to 20", "change the number of torches to 12", "there are 30 vests now", "fix vest count 40", typos forgiven, a reason may follow "because ..."). It goes to the existing flow `inv2-count-item`, which now asks "Why? For example: counted again" (a button, "No special reason", uses "Updated through the Assistant") and calls the same `SetCount` as the screens. A numbered piece goes to the new look-up `inv-count-single` (explains, offers Take back / Lost / Write off). Several items with the same name are never guessed: it asks which. New flows `inv-retire` ("delete radio 001", "delete the vests", "remove item X from the store", "retire ...", "hide ..."; the Guardian's "delete" is no longer answered with "I never delete anything", others still are), `inv-restore` ("bring back radio 001", "restore the vests") and `inv-retired-list` ("show retired items"). Retire asks why (button uses "Retired through the Assistant"), asks the second yes/no when the store still has stock, and the summary says "This takes it off the lists. Nothing is erased; the history stays."
- Phone and website: the pencil on an item opens "Edit <item>" (rename as before) with "Fix count" (counted items) and "Recent purchases" below it; Add stock gets a "Purchase details (optional)" part. Money on screens is shown with the naira sign and thousands separators.

### Protected Finance seat (2026-10-16, server built, not deployed; full rules in FINANCE_SEAT_PROTECTION.md, exact bodies in FINANCE_CONTRACT.md)
New header on every Finance call: `X-Device-Id` (the holder's Finance phone/browser id; CORS now allows it; deploy the server before the website). Finance routes (`/api/v1/finance/*`) refuse with 403 and `data.reason` = `update_app` | `needs_seat_code` | `wrong_device` when the request is not from the holder's registered Finance device.
Seat routes (Finance holders only, from any device, behind `AuthMiddlewareFinanceSeat`):
- `GET /api/v1/finance/seat` (status, holders, waiting requests), `POST /api/v1/finance/seat/code` (first seat code, registers the device), `PUT /api/v1/finance/seat/code` (change), `POST /api/v1/finance/device/register` (seat code, moves the Finance device), `POST /api/v1/finance/seat/handover`, `POST /api/v1/finance/seat/remove-other`, `POST /api/v1/finance/seat/proposals/{id}/approve`, `POST /api/v1/finance/seat/proposals/{id}/refuse`, `POST /api/v1/finance/seat/test-alert` (holders only, any phone; sends ONE plain test email at once to every address in FINANCE_ALERT_EMAIL, no amounts; answers with a plain sentence and `data.result` = `sent` 200, `not_configured` 503, `bad_login` 502, `cannot_connect` 502, `rejected` 502, `too_often` 429 (3 per holder per hour), `failed` 500; never returns the password or the mail server's own text; writes a `test_email` line in the Finance trail and tells no other holder).
Admin routes (Admin only, no Finance data): `POST /api/v1/admin/finance-seat/proposals`, `GET /api/v1/admin/finance-seat/proposals`, `POST /api/v1/admin/finance-seat/proposals/{id}/withdraw`.
Changed existing calls: `PATCH /api/v1/admin/users/{id}/roles` (400) and `POST /api/v1/admin/register` / bulk import (per-row error) refuse an Admin+Finance account, a direct grant while someone holds the seat, and taking the role from a holder; `PATCH`/`DELETE /api/v1/admin/users/{id}` (403) refuse to suspend/deactivate/delete a holder. `POST /api/v1/admin/users/{id}/reset-password` still works for a holder but is alerted. The Admin's Assistant "give/take the Finance role" now sends a request to the holders.

### Finance: payee confirms by link (2026-10-16, local only, not committed, not deployed)
Plain-language rules: `FINANCE_CONFIRM_LINKS.md`. Exact JSON: `FINANCE_CONTRACT.md`, section "Payee confirms by link".

Steward routes (under `/api/v1/finance`, Finance holders only, from their registered Finance phone; the Admin and everyone else get 403):
- `POST /api/v1/finance/documents/{kind}/{id}/confirm-link` - kind = `voucher` or `advance` only. Makes a link (withdraws the older waiting one). **201** `{url, expires_at, status, number, party_name, days, replaced}`. `url` (with the secret) is returned this ONE time only.
- `GET /api/v1/finance/documents/{kind}/{id}/confirm-link` - where the latest link stands (`none|open|confirmed|disputed|withdrawn|expired`, `created_at`, `expires_at`, `responded_at`, `typed_name`, `dispute_note`). NEVER returns the address or the secret.
- `DELETE /api/v1/finance/documents/{kind}/{id}/confirm-link` - takes the waiting link back.
- `GET /documents/{kind}/{id}` and `GET /documents` gain `payee_confirmation` (same object as above, or `null`).

PUBLIC routes (NO sign-in, not behind the Finance door; rate limited; cross-origin only from the organisation's websites):
- `GET /api/v1/public/finance-confirm/{token}` - the facts of one payment: `heading, kind, kind_title, number, date, party_label, paid_to, purpose, amount_ngn, amount_words, from ("the Steward"), status`. Nothing else.
- `POST /api/v1/public/finance-confirm/{token}` body `{"action":"confirm"|"dispute","name":"","note":""}` -> **201** `{status, message}`. `name` 2 to 80 letters, required to confirm; `note` up to 255.
- Every unknown, expired, taken-back or cancelled-document link: **404** `This link is not valid any more. Ask the Steward for a new one.` An already answered link: **409** `You have already answered this. Thank you.` Too many tries: **429** (20 requests a minute per address, 5 answers per link per 10 minutes).
- Table `fin_confirm_links`. Assistant (holders only): `fin-confirm-who`, `fin-confirm-list`, `fin-confirm-make` (a pointer only). Guide topic `fin-confirm-link`. Tutor target `fin.confirm_link`. Private warning check `confirm_not_answered`.
- Setting: `FINANCE_CONFIRM_BASE_URL` (default `https://koinoniaspecialforces.vercel.app`). The server's request log writes `/api/v1/public/<name>/[hidden]` instead of the secret.
