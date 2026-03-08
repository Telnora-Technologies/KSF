# KSF Chat & Direct Messaging API Documentation

This document covers the Chat and Direct Message APIs for the KSF service, including role-based permissions, unit/team chat rooms, and real-time messaging features.

## Overview

The chat system provides:
- **Chat Rooms**: Group conversations with role-based permissions
- **Direct Messages**: One-on-one encrypted conversations
- **Unit Chat**: Automatic team chat rooms based on organizational units
- **Role-based Rooms**: Chat rooms restricted to specific user roles
- **Message Features**: Reactions, pinning, replying, and search

## Authentication

All endpoints require authentication via Bearer token in the Authorization header:
```
Authorization: Bearer <token>
```

---

## Chat Rooms API

Base URL: `/api/v1/chat`

### Room Types

| Type | Description |
|------|-------------|
| `custom` | User-created rooms with custom membership |
| `unit` | Auto-created for organizational units |
| `sub_unit` | Auto-created for sub-units |
| `announce` | Announcement channels (admins can post) |
| `direct` | Direct message rooms (2 participants) |

### Member Roles

| Role | Description | Permissions |
|------|-------------|-------------|
| `owner` | Room creator/owner | All permissions |
| `admin` | Room administrator | Manage members, settings |
| `moderator` | Room moderator | Pin messages, manage content |
| `member` | Regular member | Send/read messages |

---

### Rooms

#### Create Chat Room
```http
POST /api/v1/chat/rooms
```

**Request Body:**
```json
{
  "name": "Team Discussion",
  "description": "Optional description",
  "room_type": "custom",
  "members": [1, 2, 3],
  "is_announcement_only": false,
  "allowed_roles": ["ROLE_ADMIN", "ROLE_UNIT_HEAD"]
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "name": "Team Discussion",
    "room_type": "custom",
    "creator_id": 5,
    "created_at": "2024-01-15T10:00:00Z"
  },
  "message": "Chat room created"
}
```

#### Get User's Chat Rooms
```http
GET /api/v1/chat/rooms?limit=20&offset=0
```

**Response:**
```json
{
  "success": true,
  "data": {
    "rooms": [
      {
        "id": 1,
        "name": "Team Discussion",
        "room_type": "custom",
        "last_message": {
          "content": "Hello everyone!",
          "sender_name": "John",
          "sent_at": "2024-01-15T12:00:00Z"
        },
        "unread_count": 3
      }
    ],
    "total": 5,
    "limit": 20,
    "offset": 0
  }
}
```

#### Get Chat Room Details
```http
GET /api/v1/chat/rooms/{id}
```

#### Update Chat Room
```http
PUT /api/v1/chat/rooms/{id}
```

**Request Body:**
```json
{
  "name": "Updated Name",
  "description": "New description"
}
```

#### Delete Chat Room
```http
DELETE /api/v1/chat/rooms/{id}
```

---

### Messages

#### Send Message
```http
POST /api/v1/chat/rooms/{id}/messages
```

**Request Body:**
```json
{
  "content": "Hello everyone!",
  "reply_to_id": null,
  "message_type": "text",
  "media_urls": ""
}
```

#### Get Room Messages
```http
GET /api/v1/chat/rooms/{id}/messages?limit=50&offset=0
```

#### Edit Message
```http
PUT /api/v1/chat/messages/{id}
```

**Request Body:**
```json
{
  "content": "Updated message content"
}
```

#### Delete Message
```http
DELETE /api/v1/chat/messages/{id}
```

#### Search Messages
```http
GET /api/v1/chat/rooms/{id}/messages/search?q=search+term&limit=50&offset=0
```

---

### Message Reactions

#### Add Reaction
```http
POST /api/v1/chat/rooms/{id}/messages/{message_id}/reactions
```

**Request Body:**
```json
{
  "emoji": "👍"
}
```

#### Remove Reaction
```http
DELETE /api/v1/chat/rooms/{id}/messages/{message_id}/reactions
```

**Request Body:**
```json
{
  "emoji": "👍"
}
```

#### Get Reactions
```http
GET /api/v1/chat/rooms/{id}/messages/{message_id}/reactions
```

---

### Message Pinning

#### Pin Message
```http
POST /api/v1/chat/rooms/{id}/messages/{message_id}/pin
```

#### Unpin Message
```http
POST /api/v1/chat/rooms/{id}/messages/{message_id}/unpin
```

#### Get Pinned Messages
```http
GET /api/v1/chat/rooms/{id}/messages/pinned
```

---

### Member Management

#### Get Room Members
```http
GET /api/v1/chat/rooms/{id}/members
```

#### Get Members with Details
```http
GET /api/v1/chat/rooms/{id}/members/details
```

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "user_id": 1,
      "firstname": "John",
      "lastname": "Doe",
      "role": "admin",
      "nickname": "JD",
      "is_muted": false,
      "joined_at": "2024-01-15T10:00:00Z"
    }
  ]
}
```

#### Add Member(s) to Room
```http
POST /api/v1/chat/rooms/{id}/members
```

**Single Member:**
```json
{
  "user_id": 5
}
```

**Multiple Members:**
```json
{
  "user_ids": [5, 6, 7],
  "role": "member"
}
```

#### Update Member Role
```http
PUT /api/v1/chat/rooms/{id}/members/role
```

**Request Body:**
```json
{
  "user_id": 5,
  "new_role": "moderator"
}
```

#### Remove Member
```http
DELETE /api/v1/chat/rooms/{id}/members/{user_id}
```

#### Transfer Ownership
```http
POST /api/v1/chat/rooms/{id}/transfer-ownership
```

**Request Body:**
```json
{
  "new_owner_id": 5
}
```

---

### Member Settings

#### Toggle Mute Notifications
```http
POST /api/v1/chat/rooms/{id}/mute
```

**Response:**
```json
{
  "success": true,
  "data": {
    "is_muted": true
  }
}
```

#### Set Nickname
```http
PUT /api/v1/chat/rooms/{id}/nickname
```

**Request Body:**
```json
{
  "nickname": "My Display Name"
}
```

---

### Room Settings

#### Get Room Settings
```http
GET /api/v1/chat/rooms/{id}/settings
```

**Response:**
```json
{
  "success": true,
  "data": {
    "room_id": 1,
    "allow_message_editing": true,
    "allow_message_deletion": true,
    "allow_reactions": true,
    "allow_file_sharing": true,
    "max_file_size_mb": 10,
    "allowed_file_types": "jpg,png,pdf,doc",
    "slow_mode_seconds": 0
  }
}
```

#### Update Room Settings
```http
PUT /api/v1/chat/rooms/{id}/settings
```

---

### Read Status

#### Mark Messages as Read
```http
POST /api/v1/chat/rooms/{id}/mark-read
```

#### Get Unread Count
```http
GET /api/v1/chat/rooms/{id}/unread-count
```

---

### Unit/Team Chat Rooms

#### Get User's Unit Rooms
```http
GET /api/v1/chat/rooms/unit
```

Returns all unit and sub-unit chat rooms for the current user.

#### Create/Get Unit Chat
```http
POST /api/v1/chat/rooms/unit
```

**Request Body:**
```json
{
  "unit_id": 1,
  "unit_name": "Security Team Alpha"
}
```

---

### Role-based Rooms

#### Get Available Rooms
```http
GET /api/v1/chat/rooms/available?limit=20&offset=0
```

Returns chat rooms the user can join based on their role.

#### Create Role-based Room
```http
POST /api/v1/chat/rooms/role-based
```

**Request Body:**
```json
{
  "name": "Unit Heads Discussion",
  "description": "For all unit heads",
  "allowed_roles": ["ROLE_UNIT_HEAD", "ROLE_ADMIN"]
}
```

#### Join Room
```http
POST /api/v1/chat/rooms/{id}/join
```

#### Leave Room
```http
POST /api/v1/chat/rooms/{id}/leave
```

---

## Direct Messages API

Base URL: `/api/v1/messages`

### Conversations

#### Send Message
```http
POST /api/v1/messages
```

**Request Body:**
```json
{
  "user_id": 5,
  "content": "Hello!",
  "media_urls": "",
  "is_encrypted": true
}
```

Creates a conversation if one doesn't exist, then sends the message.

#### Get All Conversations
```http
GET /api/v1/messages?limit=20&offset=0
```

**Response:**
```json
{
  "success": true,
  "data": {
    "conversations": [
      {
        "conversation": {
          "id": 1,
          "user_id_1": 1,
          "user_id_2": 5,
          "other_user": {
            "id": 5,
            "firstname": "Jane",
            "lastname": "Doe"
          }
        },
        "unread_count": 2
      }
    ],
    "total": 5
  }
}
```

#### Get Conversation Messages
```http
GET /api/v1/messages/conversation/{conversation_id}?limit=50&offset=0
```

#### Start or Get Conversation
```http
POST /api/v1/messages/conversation/start
```

**Request Body:**
```json
{
  "user_id": 5
}
```

#### Get Conversation by User
```http
GET /api/v1/messages/conversation/user/{user_id}
```

---

### Message Operations

#### Edit Message
```http
PUT /api/v1/messages/message/{message_id}
```

**Request Body:**
```json
{
  "content": "Updated content"
}
```

#### Delete Message
```http
DELETE /api/v1/messages/message/{message_id}
```

#### Search Messages
```http
GET /api/v1/messages/conversation/{conversation_id}/search?q=search+term
```

#### Mark as Read
```http
POST /api/v1/messages/conversation/{conversation_id}/read
```

#### Toggle Block
```http
POST /api/v1/messages/conversation/{conversation_id}/block
```

---

### User Discovery

#### Get Chattable Users
```http
GET /api/v1/messages/users?search=john&limit=20&offset=0
```

Returns users that the current user can message.

#### Get Team Members
```http
GET /api/v1/messages/users/team
```

Returns team members from the same unit.

#### Get Unit Head
```http
GET /api/v1/messages/users/unit-head
```

Returns the unit head for the current user's unit.

#### Get Online Statuses
```http
POST /api/v1/messages/users/online
```

**Request Body:**
```json
{
  "user_ids": [1, 2, 3, 4, 5]
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "1": true,
    "2": false,
    "3": true
  }
}
```

---

## WebSocket Connections

### Chat Room WebSocket
```
ws://{host}/ws/chat?room_id={id}&token={jwt_token}
```

### Direct Message WebSocket
```
ws://{host}/ws/direct-message?token={jwt_token}
```

### Message Types

**Incoming Messages:**
```json
{
  "type": "message",
  "data": {
    "id": 123,
    "content": "Hello!",
    "sender_id": 5,
    "sent_at": "2024-01-15T12:00:00Z"
  }
}
```

**Typing Indicator:**
```json
{
  "type": "typing",
  "data": {
    "user_id": 5,
    "is_typing": true
  }
}
```

**Online Status:**
```json
{
  "type": "status",
  "data": {
    "user_id": 5,
    "is_online": true
  }
}
```

---

## Role-based Access Control

The chat system enforces role-based permissions:

### System Roles
| Role | Code | Description |
|------|------|-------------|
| Gideon | `ROLE_GIDEON` | Super admin |
| Admin | `ROLE_ADMIN` | System administrator |
| Unit Head | `ROLE_UNIT_HEAD` | Head of organizational unit |
| Team Member | `ROLE_TEAM_MEMBER` | Regular team member |
| Monitoring | `ROLE_MONITORING` | Monitoring staff |
| Patrol | `ROLE_PATROL` | Patrol officers |
| Traffic Control | `ROLE_TRAFFIC_CONTROL` | Traffic controllers |
| Security | `ROLE_SECURITY` | Security personnel |

### Permission Matrix

| Action | Owner | Admin | Moderator | Member |
|--------|-------|-------|-----------|--------|
| Send Messages | ✓ | ✓ | ✓ | ✓ |
| Edit Own Messages | ✓ | ✓ | ✓ | ✓ |
| Delete Own Messages | ✓ | ✓ | ✓ | ✓ |
| Pin Messages | ✓ | ✓ | ✓ | ✗ |
| Add Members | ✓ | ✓ | ✗ | ✗ |
| Remove Members | ✓ | ✓ | ✗ | ✗ |
| Update Roles | ✓ | ✓ | ✗ | ✗ |
| Update Settings | ✓ | ✓ | ✗ | ✗ |
| Delete Room | ✓ | ✗ | ✗ | ✗ |
| Transfer Ownership | ✓ | ✗ | ✗ | ✗ |

---

## Error Responses

All endpoints return errors in this format:
```json
{
  "success": false,
  "data": null,
  "message": "Error description"
}
```

### Common Error Codes
| Status | Description |
|--------|-------------|
| 400 | Bad Request - Invalid input |
| 401 | Unauthorized - Invalid/missing token |
| 403 | Forbidden - Insufficient permissions |
| 404 | Not Found - Resource not found |
| 500 | Internal Server Error |

---

## Encryption

Direct messages are encrypted using AES-256-GCM:
- Messages are encrypted before storage
- Decryption happens on retrieval
- Set `is_encrypted: true` when sending (default)
- Media URLs can be stored separately

---

## Best Practices

1. **Pagination**: Always use `limit` and `offset` for list endpoints
2. **WebSocket**: Use WebSocket for real-time updates
3. **Search**: Use search endpoints instead of client-side filtering
4. **Reactions**: Use standard emoji for reactions
5. **Files**: Check room settings for allowed file types before upload
6. **Notifications**: Respect user's mute settings
