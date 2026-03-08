# Transport Unit API Documentation

## Overview

The Transport Unit API provides comprehensive management of transport operations for KSF programs including route planning, vehicle allocation, coordinator assignments, real-time tracking, and reporting.

## Base URL
```
/api/v1/transport
```

## Authentication

All endpoints require Bearer token authentication in the Authorization header:
```
Authorization: Bearer <your_jwt_token>
```

### Role-Based Access Control

The Transport Unit has three distinct roles:

- **Transport Lead** (`transport_lead`): Full control of the Transport Unit
  - Creates/manages programs and routes
  - Assigns coordinators and vehicles
  - Resolves alerts and generates reports
  - Also includes Admin and Gideon roles

- **Transport Dispatcher** (`transport_dispatcher`): Operations support
  - Updates vehicle movement statuses
  - Monitors routes and alerts
  - Cannot assign vehicles or close phases

- **Transport Coordinator** (`transport_coordinator`): Data entry only
  - Submits real-time field data for assigned route
  - Cannot view other routes or system-wide data
  - Cannot create routes or assign vehicles

---

## Dashboard

### Get Dashboard Overview
Retrieves real-time metrics and overview for a program.

**Endpoint:** `GET /api/v1/transport/dashboard/overview?program_id={id}`

**Access:** All authenticated users

**Query Parameters:**
- `program_id` (required): Program ID

**Response:**
```json
{
  "success": true,
  "data": {
    "program_id": 1,
    "program_name": "Sunday Service",
    "status": "pickup_active",
    "total_routes": 5,
    "total_expected_attendance": 250,
    "total_confirmed_attendance": 210,
    "total_seats_assigned": 230,
    "coverage_percentage": 84.0,
    "active_vehicles": 8,
    "routes_requiring_action": 1,
    "open_alerts": 2
  },
  "message": "Dashboard overview retrieved successfully"
}
```

---

## Programs

### Create Program
Creates a new transport program.

**Endpoint:** `POST /api/v1/transport/programs`

**Access:** Transport Lead only

**Request Body:**
```json
{
  "name": "Sunday Service",
  "venue_name": "Main Auditorium",
  "venue_address": "123 Church Street, City",
  "pickup_window": "08:00 - 09:30",
  "return_window": "13:00 - 14:30",
  "notes": "Special event with extended hours",
  "program_date": "2025-02-02T00:00:00Z"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "name": "Sunday Service",
    "status": "planned",
    "created_at": "2025-01-31T10:00:00Z"
  },
  "message": "Program created successfully"
}
```

### Get All Programs
Retrieves all programs with optional filtering.

**Endpoint:** `GET /api/v1/transport/programs`

**Query Parameters:**
- `status` (optional): Filter by status (planned, pickup_active, return_active, closed)
- `page` (optional): Page number (default: 1)
- `limit` (optional): Items per page (default: 20)

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "name": "Sunday Service",
      "venue_name": "Main Auditorium",
      "status": "planned",
      "program_date": "2025-02-02T00:00:00Z"
    }
  ],
  "message": "Programs retrieved successfully",
  "metadata": {
    "total": 10,
    "page": 1,
    "limit": 20
  }
}
```

### Get Program by ID
Retrieves detailed information about a specific program.

**Endpoint:** `GET /api/v1/transport/programs/{id}`

### Update Program
Updates program details.

**Endpoint:** `PUT /api/v1/transport/programs/{id}`

**Access:** Transport Lead only

### Update Program Status
Changes the program status (planned → pickup_active → return_active → closed).

**Endpoint:** `PUT /api/v1/transport/programs/{id}/status`

**Access:** Transport Lead only

**Request Body:**
```json
{
  "status": "pickup_active"
}
```

### Delete Program
Deletes a program and all associated data.

**Endpoint:** `DELETE /api/v1/transport/programs/{id}`

**Access:** Transport Lead only

### Get Program Overview Metrics
Retrieves detailed metrics for a program.

**Endpoint:** `GET /api/v1/transport/programs/{id}/overview`

### Get Routes by Program
Retrieves all routes for a specific program.

**Endpoint:** `GET /api/v1/transport/programs/{program_id}/routes`

---

## Routes

### Create Route
Creates a new transport route within a program.

**Endpoint:** `POST /api/v1/transport/routes`

**Access:** Transport Lead only

**Request Body:**
```json
{
  "name": "Zone A - North Route",
  "program_id": 1,
  "meeting_point_address": "123 North Street, City",
  "meeting_point_lat": 6.5244,
  "meeting_point_lng": 3.3792,
  "pickup_time_window": "08:00 - 08:30",
  "expected_attendance": 50,
  "estimated_arrival": "09:15",
  "notes": "Main pickup point for northern zone"
}
```

### Get All Routes
Retrieves all routes across all programs.

**Endpoint:** `GET /api/v1/transport/routes`

**Query Parameters:**
- `page` (optional): Page number (default: 1)
- `limit` (optional): Items per page (default: 20)

### Get Route by ID
Retrieves detailed route information including coordinator, vehicles, and data logs.

**Endpoint:** `GET /api/v1/transport/routes/{id}`

**Response:**
```json
{
  "success": true,
  "data": {
    "route": {
      "id": 1,
      "name": "Zone A - North Route",
      "meeting_point_address": "123 North Street",
      "expected_attendance": 50,
      "status": "active"
    },
    "coordinator": {
      "id": 5,
      "firstname": "John",
      "lastname": "Doe"
    },
    "vehicles": [
      {
        "id": 1,
        "vehicle_type": "bus",
        "capacity": 30,
        "driver_name": "Driver A",
        "plate_number": "ABC-123",
        "current_status": "loading"
      }
    ],
    "latest_confirmed_count": 45,
    "current_capacity_gap": -15,
    "data_log_entries": []
  }
}
```

### Update Route
Updates route details.

**Endpoint:** `PUT /api/v1/transport/routes/{id}`

**Access:** Transport Lead only

### Update Route Status
Updates the operational status of a route.

**Endpoint:** `PUT /api/v1/transport/routes/{id}/status`

**Access:** Transport Lead or Dispatcher

**Request Body:**
```json
{
  "status": "active"
}
```

**Statuses:** planned, active, pickup_done, return, completed

### Delete Route
Deletes a route.

**Endpoint:** `DELETE /api/v1/transport/routes/{id}`

**Access:** Transport Lead only

---

## Coordinators

### Assign Coordinator
Assigns a coordinator to a route.

**Endpoint:** `POST /api/v1/transport/routes/{route_id}/coordinators`

**Access:** Transport Lead only

**Request Body:**
```json
{
  "coordinator_id": 5
}
```

### Remove Coordinator
Removes the coordinator from a route.

**Endpoint:** `DELETE /api/v1/transport/routes/{route_id}/coordinators`

**Access:** Transport Lead only

### Get My Assigned Route (Coordinator View)
Retrieves the route assigned to the logged-in coordinator.

**Endpoint:** `GET /api/v1/transport/coordinator/my-route`

**Access:** Transport Coordinator only

**Response:**
```json
{
  "success": true,
  "data": {
    "route_id": 1,
    "route_name": "Zone A - North Route",
    "meeting_point_address": "123 North Street",
    "meeting_point_lat": 6.5244,
    "meeting_point_lng": 3.3792,
    "pickup_time_window": "08:00 - 08:30",
    "expected_attendance": 50,
    "program_name": "Sunday Service",
    "venue_name": "Main Auditorium",
    "last_submitted_count": 45,
    "program_status": "pickup_active",
    "route_status": "active"
  }
}
```

### Submit Coordinator Data
Allows coordinator to submit real-time field data.

**Endpoint:** `POST /api/v1/transport/coordinator/routes/{route_id}/data`

**Access:** Transport Coordinator only (must be assigned to the route)

**Request Body:**
```json
{
  "confirmed_live_count": 45,
  "route_status": "loading",
  "issue_flags": "None",
  "notes": "Running 5 minutes behind schedule"
}
```

---

## Fleet (Vehicles)

### Create Vehicle
Adds a new vehicle to the transport fleet.

**Endpoint:** `POST /api/v1/transport/fleet/vehicles`

**Access:** Transport Lead only

**Request Body:**
```json
{
  "plate_number": "ABC-123",
  "vehicle_type": "bus",
  "make": "Toyota",
  "model": "Coaster",
  "year": 2022,
  "color": "White",
  "capacity": 30,
  "driver_id": 10,
  "notes": "Main vehicle for long routes"
}
```

### Get All Vehicles
Retrieves all vehicles in the fleet.

**Endpoint:** `GET /api/v1/transport/fleet/vehicles`

**Query Parameters:**
- `is_active` (optional): Filter by active status (true/false)
- `page` (optional): Page number
- `limit` (optional): Items per page

### Get Vehicle by ID
Retrieves vehicle details.

**Endpoint:** `GET /api/v1/transport/fleet/vehicles/{id}`

### Update Vehicle
Updates vehicle information.

**Endpoint:** `PUT /api/v1/transport/fleet/vehicles/{id}`

**Access:** Transport Lead only

### Delete Vehicle
Removes a vehicle from the fleet.

**Endpoint:** `DELETE /api/v1/transport/fleet/vehicles/{id}`

**Access:** Transport Lead only

### Get Vehicle History
Retrieves assignment history for a vehicle.

**Endpoint:** `GET /api/v1/transport/fleet/vehicles/{id}/history`

---

## Vehicle Assignments

### Assign Vehicle to Route
Assigns a vehicle to a route for pickup or return.

**Endpoint:** `POST /api/v1/transport/vehicle-assignments`

**Access:** Transport Lead only

**Request Body:**
```json
{
  "route_id": 1,
  "vehicle_id": 2,
  "is_return_trip": false,
  "notes": "Main vehicle for this route"
}
```

### Get Vehicle Assignments by Route
Retrieves all vehicle assignments for a route.

**Endpoint:** `GET /api/v1/transport/routes/{route_id}/vehicles`

**Query Parameters:**
- `is_return` (optional): Filter by return trips (true/false)

### Update Vehicle Status
Updates the movement status of an assigned vehicle.

**Endpoint:** `PUT /api/v1/transport/vehicle-assignments/{id}/status`

**Access:** Transport Lead or Dispatcher

**Request Body:**
```json
{
  "status": "loading",
  "notes": "Passengers boarding"
}
```

**Status Flow:**
- `assigned` → `dispatched` → `arrived_pickup` → `loading` → `departed_pickup` → `arrived_venue`
- For return: `assigned` → `return_loading` → `return_departed` → `return_completed`

### Remove Vehicle Assignment
Removes a vehicle from a route.

**Endpoint:** `DELETE /api/v1/transport/vehicle-assignments/{id}`

**Access:** Transport Lead only

---

## Alerts

### Create Alert
Creates a new transport alert (manual or system-generated).

**Endpoint:** `POST /api/v1/transport/alerts`

**Request Body:**
```json
{
  "type": "vehicle_delay",
  "severity": "medium",
  "title": "Vehicle Running Late",
  "description": "Vehicle ABC-123 is 15 minutes behind schedule",
  "route_id": 1,
  "vehicle_id": 2,
  "program_id": 1
}
```

**Alert Types:**
- `capacity_shortage`: Not enough seats for confirmed attendees
- `coordinator_inactive`: No data submission in expected timeframe
- `vehicle_delay`: Vehicle not moving as scheduled
- `route_issue`: General route problems
- `breakdown`: Vehicle breakdown

**Severity Levels:** low, medium, high, critical

### Get Alerts by Program
Retrieves alerts for a program with filtering.

**Endpoint:** `GET /api/v1/transport/alerts/program/{program_id}`

**Query Parameters:**
- `is_resolved` (optional): Filter by resolution status
- `severity` (optional): Filter by severity level
- `page` (optional): Page number
- `limit` (optional): Items per page

### Get Alert by ID
Retrieves alert details.

**Endpoint:** `GET /api/v1/transport/alerts/{id}`

### Resolve Alert
Marks an alert as resolved.

**Endpoint:** `PUT /api/v1/transport/alerts/{id}/resolve`

**Access:** Transport Lead only

**Request Body:**
```json
{
  "resolution_notes": "Sent backup vehicle, all passengers picked up"
}
```

### Get Active Alert Count
Gets the count of unresolved alerts for a program.

**Endpoint:** `GET /api/v1/transport/alerts/program/{program_id}/active-count`

---

## Operations Log

### Get Operations Logs
Retrieves audit trail of all transport operations.

**Endpoint:** `GET /api/v1/transport/operations-log`

**Access:** Transport Lead or Admin

**Query Parameters:**
- `entity_type` (optional): Filter by entity type (program, route, vehicle, alert)
- `entity_id` (optional): Filter by specific entity ID
- `page` (optional): Page number
- `limit` (optional): Items per page

---

## Shifts & Roster

### Create Shift
Creates a duty shift for transport staff.

**Endpoint:** `POST /api/v1/transport/shifts`

**Access:** Transport Lead only

**Request Body:**
```json
{
  "user_id": 5,
  "program_id": 1,
  "start_time": "2025-02-02T07:00:00Z",
  "end_time": "2025-02-02T15:00:00Z",
  "shift_type": "full",
  "notes": "Lead coordinator for pickup and return"
}
```

**Shift Types:** pickup, return, full

### Get Shift by ID
Retrieves shift details.

**Endpoint:** `GET /api/v1/transport/shifts/{id}`

### Get Shifts by Program
Retrieves all shifts for a program.

**Endpoint:** `GET /api/v1/transport/shifts/program/{program_id}`

### Get My Shifts
Retrieves shifts for the logged-in user.

**Endpoint:** `GET /api/v1/transport/shifts/my-shifts`

### Update Shift
Updates shift details.

**Endpoint:** `PUT /api/v1/transport/shifts/{id}`

**Access:** Transport Lead only

### Check In/Out
Records check-in or check-out for a shift.

**Endpoint:** `POST /api/v1/transport/shifts/{id}/checkin`

**Request Body:**
```json
{
  "action": "check_in"
}
```

### Delete Shift
Removes a shift.

**Endpoint:** `DELETE /api/v1/transport/shifts/{id}`

**Access:** Transport Lead only

---

## Return Transport

### Submit Return Data
Coordinators submit return transportation data.

**Endpoint:** `POST /api/v1/transport/return/routes/{route_id}/data`

**Access:** Transport Coordinator only

**Request Body:**
```json
{
  "return_expected_count": 45,
  "extra_riders_count": 3,
  "notes": "3 additional family members joining"
}
```

### Get Return Status
Retrieves return transport status for a route.

**Endpoint:** `GET /api/v1/transport/return/routes/{route_id}`

**Response:**
```json
{
  "success": true,
  "data": {
    "route_id": 1,
    "route_name": "Zone A - North Route",
    "return_expected_count": 45,
    "extra_riders_count": 3,
    "total_return_demand": 48,
    "available_capacity": 50,
    "capacity_gap": 2,
    "submitted_by": "John Doe",
    "submitted_at": "2025-02-02T13:00:00Z",
    "assigned_vehicles": [
      {
        "id": 1,
        "plate_number": "ABC-123",
        "capacity": 30,
        "driver_name": "Driver A",
        "status": "return_loading"
      }
    ]
  }
}
```

### Assign Return Vehicle
Assigns a vehicle for return transport.

**Endpoint:** `POST /api/v1/transport/return/assign-vehicle`

**Access:** Transport Lead only

**Request Body:**
```json
{
  "return_transport_id": 1,
  "vehicle_id": 2
}
```

### Update Return Vehicle Status
Updates the status of a return vehicle.

**Endpoint:** `PUT /api/v1/transport/return/assignments/{id}/status`

**Access:** Transport Lead or Dispatcher

**Request Body:**
```json
{
  "status": "return_departed"
}
```

**Statuses:** assigned, return_loading, return_departed, return_completed

---

## Error Responses

All endpoints return errors in the following format:

```json
{
  "success": false,
  "data": null,
  "message": "Error description",
  "error": null
}
```

### HTTP Status Codes

- `200 OK`: Successful GET, PUT requests
- `201 Created`: Successful POST requests
- `400 Bad Request`: Validation errors or invalid data
- `401 Unauthorized`: Missing or invalid authentication
- `403 Forbidden`: Insufficient permissions
- `404 Not Found`: Resource not found
- `500 Internal Server Error`: Server-side errors

---

## Core Operational Principle

**"Field staff report facts. The Transport Unit makes decisions."**

- **Transport Coordinator** (`transport_coordinator`): Submit data for their assigned route only
- **Transport Dispatcher** (`transport_dispatcher`): Update vehicle movement statuses
- **Transport Lead** (`transport_lead`): Create routes, assign vehicles, resolve alerts, access reports
- **Admin/Gideon**: Full access to all features

This structure ensures:
- Accurate attendance tracking
- Efficient vehicle allocation
- Clear accountability
- Data-driven decision making

### Role Constants

```go
ROLE_TRANSPORT_LEAD         = "transport_lead"
ROLE_TRANSPORT_DISPATCHER   = "transport_dispatcher"
ROLE_TRANSPORT_COORDINATOR  = "transport_coordinator"
```
