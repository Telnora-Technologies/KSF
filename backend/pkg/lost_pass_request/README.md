# Lost VIP Pass Request Module

A comprehensive module for managing lost VIP pass requests. Allows users to report lost passes and Gideon users to approve, reject, or resolve requests.

## Features

- **Create Lost Pass Request**: Report a lost VIP pass
- **List Requests**: View all lost pass requests with filters (status, pass_type, pass_number) and pagination
- **Get Request Details**: Retrieve specific request information
- **Approve Requests**: Gideon approval with notes
- **Reject Requests**: Gideon rejection with reason
- **Resolve Requests**: Mark requests as resolved with replacement status
- **My Requests**: View requests created by the current user

## API Endpoints

### Public Endpoints (Authenticated Users)

#### Create Lost Pass Request
```
POST /api/v1/lost-pass-request
Content-Type: application/json
Authorization: Bearer <token>

{
  "pass_number": "VIP-2024-001",
  "pass_type": "VIP",
  "description": "Lost at main entrance on Nov 22"
}

Response (201):
{
  "success": true,
  "data": {
    "id": 1,
    "pass_number": "VIP-2024-001",
    "pass_type": "VIP",
    "description": "Lost at main entrance on Nov 22",
    "status": "Pending",
    "reported_at": "2024-11-23T12:00:00Z",
    "replacement_issued": false,
    "creator_id": 5,
    "created_at": "2024-11-23T12:00:00Z",
    "updated_at": "2024-11-23T12:00:00Z"
  },
  "message": "Lost pass request created successfully"
}
```

#### List All Lost Pass Requests
```
GET /api/v1/lost-pass-request?status=Pending&pass_type=VIP&page=0&limit=10
Authorization: Bearer <token>

Response (200):
{
  "success": true,
  "data": [
    {
      "id": 1,
      "pass_number": "VIP-2024-001",
      "pass_type": "VIP",
      "description": "Lost at main entrance",
      "status": "Pending",
      "reported_at": "2024-11-23T12:00:00Z",
      "replacement_issued": false,
      "creator": {
        "id": 5,
        "name": "John Doe",
        "email": "john@example.com"
      },
      "created_at": "2024-11-23T12:00:00Z"
    }
  ],
  "message": "Lost pass requests retrieved",
  "meta": {
    "total": 15,
    "page": 0,
    "limit": 10
  }
}
```

#### Get Specific Lost Pass Request
```
GET /api/v1/lost-pass-request/{id}
Authorization: Bearer <token>

Response (200):
{
  "success": true,
  "data": {
    "id": 1,
    "pass_number": "VIP-2024-001",
    "pass_type": "VIP",
    "description": "Lost at main entrance",
    "status": "Pending",
    "reported_at": "2024-11-23T12:00:00Z",
    "replacement_issued": false,
    "creator": {
      "id": 5,
      "name": "John Doe",
      "email": "john@example.com"
    },
    "created_at": "2024-11-23T12:00:00Z",
    "updated_at": "2024-11-23T12:00:00Z"
  },
  "message": "Lost pass request retrieved"
}
```

#### Get My Lost Pass Requests
```
GET /api/v1/lost-pass-request/my-requests?page=0&limit=10
Authorization: Bearer <token>

Response (200):
{
  "success": true,
  "data": [
    {
      "id": 1,
      "pass_number": "VIP-2024-001",
      "pass_type": "VIP",
      "description": "Lost at main entrance",
      "status": "Pending",
      "reported_at": "2024-11-23T12:00:00Z",
      "replacement_issued": false,
      "created_at": "2024-11-23T12:00:00Z"
    }
  ],
  "message": "Your lost pass requests retrieved",
  "meta": {
    "total": 3,
    "page": 0,
    "limit": 10
  }
}
```


### Gideon-Only Endpoints

#### Approve Lost Pass Request
```
POST /api/v1/lost-pass-request/{id}/approve
Content-Type: application/json
Authorization: Bearer <gideon_token>

{
  "approval_notes": "Pass replacement will be issued at the main office"
}

Response (200):
{
  "success": true,
  "data": {
    "id": 1,
    "pass_number": "VIP-2024-001",
    "status": "Approved",
    "approval_notes": "Pass replacement will be issued at the main office",
    "approved_by": {
      "id": 2,
      "name": "Gideon User",
      "email": "gideon@example.com"
    },
    "updated_at": "2024-11-23T12:30:00Z"
  },
  "message": "Lost pass request approved"
}
```

#### Reject Lost Pass Request
```
POST /api/v1/lost-pass-request/{id}/reject
Content-Type: application/json
Authorization: Bearer <gideon_token>

{
  "rejection_reason": "Pass was already reported as found"
}

Response (200):
{
  "success": true,
  "data": {
    "id": 1,
    "pass_number": "VIP-2024-001",
    "status": "Rejected",
    "rejection_reason": "Pass was already reported as found",
    "approved_by": {
      "id": 2,
      "name": "Gideon User",
      "email": "gideon@example.com"
    },
    "updated_at": "2024-11-23T12:30:00Z"
  },
  "message": "Lost pass request rejected"
}
```

#### Resolve Lost Pass Request
```
POST /api/v1/lost-pass-request/{id}/resolve
Content-Type: application/json
Authorization: Bearer <gideon_token>

{
  "replacement_issued": true
}

Response (200):
{
  "success": true,
  "data": {
    "id": 1,
    "pass_number": "VIP-2024-001",
    "status": "Resolved",
    "replacement_issued": true,
    "replacement_date": "2024-11-23T13:00:00Z",
    "updated_at": "2024-11-23T13:00:00Z"
  },
  "message": "Lost pass request resolved"
}
```

## Data Model

### LostPassRequest
```go
type LostPassRequest struct {
  ID                 uint             // Primary key
  PassNumber         string           // Unique pass identifier
  PassType           string           // Type of pass (VIP, Standard, Premium)
  Description        string           // Details about the loss
  ReportedAt         time.Time        // When the loss was reported
  Status             string           // Pending, Approved, Rejected, Resolved
  ReplacementIssued  bool             // Whether replacement was issued
  ReplacementDate    *time.Time       // When replacement was issued
  ApprovedBy         *userModel.Users // Gideon user who approved/rejected
  ApprovedByID       *uint            // ID of approver
  ApprovalNotes      string           // Notes from approval
  RejectionReason    string           // Reason for rejection
  Creator            *userModel.Users // User who reported
  CreatorID          uint             // ID of reporter
  CreatedAt          time.Time        // Record creation time
  UpdatedAt          time.Time        // Last update time
}
```

## Status Flow

```
Pending → Approved → Resolved
       ↘ Rejected
```

- **Pending**: Initial state when request is created
- **Approved**: Gideon has approved the replacement
- **Rejected**: Gideon has rejected the request
- **Resolved**: Replacement has been issued or process is complete

## Query Filters

### List Requests Filters
- `status`: Filter by status (Pending, Approved, Rejected, Resolved)
- `pass_type`: Filter by pass type (VIP, Standard, Premium, etc.)
- `pass_number`: Search by pass number (partial match)
- `page`: Page number (default: 0)
- `limit`: Items per page (default: 10)

Example:
```
GET /api/v1/lost-pass-request?status=Pending&pass_type=VIP&page=0&limit=20
```

## Error Responses

### 400 Bad Request
```json
{
  "success": false,
  "data": null,
  "message": "pass_number is required"
}
```

### 401 Unauthorized
```json
{
  "success": false,
  "data": null,
  "message": "authorization header not found"
}
```

### 403 Forbidden (Gideon-only endpoints)
```json
{
  "success": false,
  "data": null,
  "message": "Unauthorized access"
}
```

### 404 Not Found
```json
{
  "success": false,
  "data": null,
  "message": "record not found"
}
```

## Authorization

- **All endpoints**: Require authentication (Bearer token)
- **Approve/Reject/Resolve**: Gideon role required
- **Create/List/Get**: Any authenticated user

## Database Schema

The module automatically creates the `lost_pass_requests` table with the following columns:

- `id` (BIGINT, PRIMARY KEY, AUTO_INCREMENT)
- `pass_number` (VARCHAR(191), INDEXED)
- `pass_type` (VARCHAR(255))
- `description` (TEXT)
- `reported_at` (TIMESTAMP)
- `status` (ENUM: 'Pending', 'Approved', 'Rejected', 'Resolved')
- `replacement_issued` (BOOLEAN, DEFAULT: false)
- `replacement_date` (TIMESTAMP, NULLABLE)
- `approved_by_id` (BIGINT, FOREIGN KEY, NULLABLE)
- `approval_notes` (TEXT)
- `rejection_reason` (TEXT)
- `creator_id` (BIGINT, FOREIGN KEY)
- `created_at` (TIMESTAMP)
- `updated_at` (TIMESTAMP)

## Integration

The module is registered in `cmd/intialize.go`:

```go
lostPassRequestInit.InitLostPassRequest(router)
```

This automatically:
1. Runs database migrations
2. Registers all API routes
3. Sets up middleware

## Usage Example

### Report a Lost Pass
```bash
curl -X POST http://localhost:8080/api/v1/lost-pass-request \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "pass_number": "VIP-2024-001",
    "pass_type": "VIP",
    "description": "Lost at main entrance on Nov 22"
  }'
```

### Approve Request (Gideon)
```bash
curl -X POST http://localhost:8080/api/v1/lost-pass-request/1/approve \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ADMIN_TOKEN" \
  -d '{
    "approval_notes": "Replacement will be issued at main office"
  }'
```

### Resolve Request (Gideon)
```bash
curl -X POST http://localhost:8080/api/v1/lost-pass-request/1/resolve \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ADMIN_TOKEN" \
  -d '{
    "replacement_issued": true
  }'
```

## Files

- `model/lost_pass_request.go` - Data models and validation
- `repository/lost_pass_request_repository.go` - Database operations
- `usecase/lost_pass_request_usecase.go` - Business logic
- `api/lost_pass_request_handler.go` - HTTP request handlers
- `api/lost_pass_request_router.go` - Route definitions
- `init/init.go` - Module initialization
