# Real-Time Chat Module

A comprehensive real-time chat system for the KSF service that enables users to communicate in chat rooms with support for messaging, member management, and read status tracking.

## Features

- **Chat Rooms**: Create and manage public/private chat rooms
- **Real-Time Messaging**: Send, edit, and delete messages
- **Member Management**: Add/remove members from rooms
- **Read Status**: Track read/unread messages
- **Message Search**: Search messages within a room
- **User Tracking**: Automatic tracking of message senders and room creators
- **Pagination**: Efficient message and room retrieval with pagination
- **Authorization**: Room-level access control and member verification

## API Endpoints

### Chat Rooms

#### Create Chat Room
```
POST /api/v1/chat/rooms
Content-Type: application/json
Authorization: Bearer {token}

{
  "name": "Team Discussion",
  "description": "General team discussions",
  "is_private": false
}

Response:
{
  "success": true,
  "data": {
    "id": 1,
    "name": "Team Discussion",
    "description": "General team discussions",
    "is_private": false,
    "created_by": 5,
    "creator": { ... },
    "created_at": "2024-11-23T12:00:00Z",
    "updated_at": "2024-11-23T12:00:00Z"
  },
  "message": "Chat room created successfully"
}
```

#### Get User's Chat Rooms
```
GET /api/v1/chat/rooms?limit=20&offset=0
Authorization: Bearer {token}

Response:
{
  "success": true,
  "data": {
    "rooms": [ ... ],
    "total": 5,
    "limit": 20,
    "offset": 0
  },
  "message": "Chat rooms retrieved"
}
```

#### Get Specific Chat Room
```
GET /api/v1/chat/rooms/{id}
Authorization: Bearer {token}

Response:
{
  "success": true,
  "data": {
    "id": 1,
    "name": "Team Discussion",
    "description": "General team discussions",
    "is_private": false,
    "created_by": 5,
    "creator": { ... },
    "created_at": "2024-11-23T12:00:00Z",
    "updated_at": "2024-11-23T12:00:00Z"
  },
  "message": "Chat room retrieved"
}
```

#### Update Chat Room
```
PUT /api/v1/chat/rooms/{id}
Content-Type: application/json
Authorization: Bearer {token}

{
  "name": "Updated Room Name",
  "description": "Updated description",
  "is_private": true
}

Response:
{
  "success": true,
  "data": { ... },
  "message": "Chat room updated successfully"
}
```

#### Delete Chat Room
```
DELETE /api/v1/chat/rooms/{id}
Authorization: Bearer {token}

Response:
{
  "success": true,
  "data": null,
  "message": "Chat room deleted successfully"
}
```

### Messages

#### Send Message
```
POST /api/v1/chat/rooms/{id}/messages
Content-Type: application/json
Authorization: Bearer {token}

{
  "content": "Hello everyone!",
  "media_urls": "[]"
}

Response:
{
  "success": true,
  "data": {
    "id": 1,
    "room_id": 1,
    "sender_id": 5,
    "sender": { ... },
    "content": "Hello everyone!",
    "media_urls": "[]",
    "is_edited": false,
    "created_at": "2024-11-23T12:05:00Z",
    "updated_at": "2024-11-23T12:05:00Z"
  },
  "message": "Message sent successfully"
}
```

#### Get Messages from Room
```
GET /api/v1/chat/rooms/{id}/messages?limit=50&offset=0
Authorization: Bearer {token}

Response:
{
  "success": true,
  "data": {
    "messages": [ ... ],
    "total": 100,
    "limit": 50,
    "offset": 0
  },
  "message": "Messages retrieved"
}
```

#### Edit Message
```
PUT /api/v1/chat/rooms/{id}/messages/{message_id}
Content-Type: application/json
Authorization: Bearer {token}

{
  "content": "Updated message content"
}

Response:
{
  "success": true,
  "data": {
    "id": 1,
    "room_id": 1,
    "sender_id": 5,
    "content": "Updated message content",
    "is_edited": true,
    "edited_at": "2024-11-23T12:10:00Z",
    "created_at": "2024-11-23T12:05:00Z",
    "updated_at": "2024-11-23T12:10:00Z"
  },
  "message": "Message updated successfully"
}
```

#### Delete Message
```
DELETE /api/v1/chat/rooms/{id}/messages/{message_id}
Authorization: Bearer {token}

Response:
{
  "success": true,
  "data": null,
  "message": "Message deleted successfully"
}
```

#### Search Messages
```
GET /api/v1/chat/rooms/{id}/messages/search?q=hello&limit=50&offset=0
Authorization: Bearer {token}

Response:
{
  "success": true,
  "data": {
    "messages": [ ... ],
    "total": 5,
    "limit": 50,
    "offset": 0
  },
  "message": "Search results retrieved"
}
```

### Room Members

#### Get Room Members
```
GET /api/v1/chat/rooms/{id}/members
Authorization: Bearer {token}

Response:
{
  "success": true,
  "data": [
    {
      "id": 5,
      "name": "John Doe",
      "email": "john@example.com",
      ...
    },
    ...
  ],
  "message": "Members retrieved"
}
```

#### Add Member to Room
```
POST /api/v1/chat/rooms/{id}/members
Content-Type: application/json
Authorization: Bearer {token}

{
  "user_id": 10
}

Response:
{
  "success": true,
  "data": null,
  "message": "Member added successfully"
}
```

#### Remove Member from Room
```
DELETE /api/v1/chat/rooms/{id}/members/{user_id}
Authorization: Bearer {token}

Response:
{
  "success": true,
  "data": null,
  "message": "Member removed successfully"
}
```

### Read Status

#### Mark Messages as Read
```
POST /api/v1/chat/rooms/{id}/mark-read
Authorization: Bearer {token}

Response:
{
  "success": true,
  "data": null,
  "message": "Marked as read"
}
```

#### Get Unread Message Count
```
GET /api/v1/chat/rooms/{id}/unread-count
Authorization: Bearer {token}

Response:
{
  "success": true,
  "data": {
    "unread_count": 5
  },
  "message": "Unread count retrieved"
}
```

## Database Models

### ChatRoom
- `id` (uint): Primary key
- `name` (string): Room name (required)
- `description` (text): Room description
- `is_private` (bool): Whether room is private
- `created_by` (uint): Creator user ID (required)
- `creator` (User): Foreign key to creator
- `created_at` (timestamp): Creation time
- `updated_at` (timestamp): Last update time
- `deleted_at` (timestamp): Soft delete time

### ChatMessage
- `id` (uint): Primary key
- `room_id` (uint): Room ID (required, indexed)
- `room` (ChatRoom): Foreign key to room
- `sender_id` (uint): Sender user ID (required, indexed)
- `sender` (User): Foreign key to sender
- `content` (text): Message content (required)
- `media_urls` (string): JSON array of media URLs
- `is_edited` (bool): Whether message was edited
- `edited_at` (timestamp): Last edit time
- `created_at` (timestamp): Creation time
- `updated_at` (timestamp): Last update time
- `deleted_at` (timestamp): Soft delete time

### ChatRoomMember
- `id` (uint): Primary key
- `room_id` (uint): Room ID (required, indexed)
- `room` (ChatRoom): Foreign key to room
- `user_id` (uint): User ID (required, indexed)
- `user` (User): Foreign key to user
- `joined_at` (timestamp): Join time
- `last_read` (timestamp): Last read timestamp
- `created_at` (timestamp): Creation time
- `updated_at` (timestamp): Last update time
- `deleted_at` (timestamp): Soft delete time

## Authorization Rules

- **Create Room**: Any authenticated user
- **Update Room**: Only room creator
- **Delete Room**: Only room creator
- **Send Message**: Only room members
- **Edit Message**: Only message sender
- **Delete Message**: Message sender or room creator
- **Add Member**: Only room creator
- **Remove Member**: Room creator or the user removing themselves
- **View Messages**: Only room members
- **View Members**: Only room members

## Usage Examples

### Create a Chat Room
```bash
curl -X POST http://localhost:8080/api/v1/chat/rooms \
  -H "Authorization: Bearer {token}" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Engineering Team",
    "description": "Discussion for engineering team",
    "is_private": false
  }'
```

### Send a Message
```bash
curl -X POST http://localhost:8080/api/v1/chat/rooms/1/messages \
  -H "Authorization: Bearer {token}" \
  -H "Content-Type: application/json" \
  -d '{
    "content": "Great work on the last sprint!",
    "media_urls": "[]"
  }'
```

### Get Messages with Pagination
```bash
curl -X GET "http://localhost:8080/api/v1/chat/rooms/1/messages?limit=20&offset=0" \
  -H "Authorization: Bearer {token}"
```

### Search Messages
```bash
curl -X GET "http://localhost:8080/api/v1/chat/rooms/1/messages/search?q=sprint" \
  -H "Authorization: Bearer {token}"
```

### Add Member to Room
```bash
curl -X POST http://localhost:8080/api/v1/chat/rooms/1/members \
  -H "Authorization: Bearer {token}" \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": 10
  }'
```

## Real-Time Features (Future Enhancement)

The current implementation provides:
- Message persistence
- Read status tracking
- Member management

For real-time capabilities, consider integrating:
- WebSocket support for live messaging
- Typing indicators
- Online user status
- Message notifications
- Presence tracking

## Error Handling

All endpoints return standardized responses:

### Success Response
```json
{
  "success": true,
  "data": { ... },
  "message": "Operation successful"
}
```

### Error Response
```json
{
  "success": false,
  "data": null,
  "message": "Error description"
}
```

## Status Codes

- `200`: OK
- `201`: Created
- `400`: Bad Request
- `401`: Unauthorized
- `403`: Forbidden
- `404`: Not Found
- `500`: Internal Server Error

## Performance Considerations

- Messages are paginated (default 50 per page)
- Rooms are paginated (default 20 per page)
- Search results are paginated
- Indexes on `room_id`, `sender_id`, and `user_id` for fast queries
- Soft deletes for data retention

## Module Structure

```
pkg/chat/
├── model/
│   └── chat.go          # Data models and validation
├── repository/
│   └── chat_repository.go  # Database operations
├── usecase/
│   └── chat_usecase.go     # Business logic
├── api/
│   ├── chat_handler.go     # HTTP handlers
│   └── chat_router.go      # Route definitions
├── init/
│   └── init.go             # Module initialization
└── README.md               # This file
```

## Integration

The chat module is automatically initialized in `cmd/intialize.go`:

```go
chatInit "github.com/ksf-service/pkg/chat/init"
...
chatInit.InitChat(router)
```

All routes are protected by `AuthMiddleware` and require a valid JWT token.
