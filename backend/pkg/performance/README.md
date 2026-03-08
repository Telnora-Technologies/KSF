# Performance Module

The Performance module provides comprehensive performance metrics and dashboards for unit members. It aggregates data from multiple sources (tasks, incidents, attendance, shifts, and response times) to give Admin, Gideon, and Unit Heads instant visibility into how each member is performing.

## Features

- **Individual Member Performance**: Get detailed performance metrics for a specific unit member
- **Unit Performance Reports**: Aggregate performance data for all members of a unit
- **All Units Overview**: View performance across all units in the system
- **Performance Scoring**: Automated calculation of performance scores (0-100) based on multiple metrics
- **Date Range Filtering**: Query performance data for any time period
- **Role-Based Access Control**: Ensure only authorized users can view performance data

## API Endpoints

### Get Member Performance
```
GET /api/v1/performance/members/{id}
```

Retrieves performance metrics for a specific unit member.

**Query Parameters:**
- `start_date` (optional): Start date in YYYY-MM-DD format (defaults to 30 days ago)
- `end_date` (optional): End date in YYYY-MM-DD format (defaults to today)

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "user": {
      "id": 5,
      "firstname": "John",
      "lastname": "Doe",
      "user_name": "johndoe"
    },
    "user_id": 5,
    "tasks_completed": 15,
    "tasks_pending": 3,
    "tasks_overdue": 1,
    "incidents_reported": 8,
    "incidents_resolved": 7,
    "incidents_open": 1,
    "attendance_rate": 95.5,
    "shifts_worked": 20,
    "shifts_missed": 1,
    "average_response_time": 45.3,
    "last_activity_at": "2025-01-20T14:30:00Z",
    "performance_score": 87.5,
    "status": "active",
    "reported_at": "2025-01-20T15:00:00Z"
  },
  "message": "Member performance retrieved successfully"
}
```

### Get Unit Performance Report
```
GET /api/v1/performance/units/{id}
```

Retrieves performance report for all members of a specific unit.

**Query Parameters:**
- `start_date` (optional): Start date in YYYY-MM-DD format (defaults to 30 days ago)
- `end_date` (optional): End date in YYYY-MM-DD format (defaults to today)

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "unit_id": 2,
    "unit_name": "Security Unit",
    "reported_at": "2025-01-20T15:00:00Z",
    "member_count": 5,
    "average_performance_score": 82.3,
    "members": [
      {
        "id": 1,
        "user_id": 5,
        "tasks_completed": 15,
        "incidents_reported": 8,
        "attendance_rate": 95.5,
        "performance_score": 87.5,
        "status": "active"
      }
    ],
    "summary": {
      "total_tasks_completed": 75,
      "total_tasks_pending": 12,
      "total_incidents_reported": 40,
      "total_incidents_resolved": 35,
      "average_attendance_rate": 92.1,
      "average_response_time": 48.2,
      "highest_performer": "John Doe",
      "lowest_performer": "Jane Smith"
    }
  },
  "message": "Unit performance report retrieved successfully"
}
```

### Get All Units Performance
```
GET /api/v1/performance/all-units
```

Retrieves performance reports for all units in the system.

**Query Parameters:**
- `start_date` (optional): Start date in YYYY-MM-DD format (defaults to 30 days ago)
- `end_date` (optional): End date in YYYY-MM-DD format (defaults to today)

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "unit_id": 1,
      "unit_name": "Operations",
      "member_count": 8,
      "average_performance_score": 84.2,
      "summary": { ... }
    },
    {
      "unit_id": 2,
      "unit_name": "Security Unit",
      "member_count": 5,
      "average_performance_score": 82.3,
      "summary": { ... }
    }
  ],
  "message": "All units performance reports retrieved successfully"
}
```

### Get User Performance by Unit
```
GET /api/v1/performance/units/{unit_id}/members/{member_id}
```

Retrieves performance metrics for a specific user within a unit.

**Query Parameters:**
- `start_date` (optional): Start date in YYYY-MM-DD format (defaults to 30 days ago)
- `end_date` (optional): End date in YYYY-MM-DD format (defaults to today)

**Response:** Same as Get Member Performance

## Performance Score Calculation

The performance score is calculated on a 0-100 scale using weighted components:

- **Incidents Resolved (30%)**: Ratio of resolved incidents to total incidents reported
- **Attendance Rate (30%)**: Percentage of shifts worked vs expected
- **Response Time (20%)**: Average time to resolve incidents
  - ≤60 minutes: 20 points
  - 60-240 minutes: Linear interpolation
  - ≥240 minutes: 0 points
- **Tasks Completed (20%)**: Ratio of completed tasks to total tasks

## Authorization

Access to performance data is controlled by user roles:

- **Gideon & Admin**: Can view all performance data across all units
- **Unit Head**: Can view performance data for their own unit
- **Other Roles**: Cannot access performance data

## Data Sources

The performance module aggregates data from:

1. **Incidents**: From the incident module
   - Incidents reported by the user
   - Incident status and resolution time
   
2. **Shifts**: From the shifts module
   - Shifts assigned to the user
   - Shift attendance and completion

3. **Tasks**: Placeholder for future task management integration
   - Task completion status
   - Task deadlines and overdue tracking

4. **Attendance**: Calculated from shift data
   - Attendance rate based on shifts worked

5. **Response Times**: Calculated from incident data
   - Average time from incident creation to resolution

## Database Models

### PerformanceMetrics
Stores individual member performance data:
- User ID and user details
- Task counts (completed, pending, overdue)
- Incident counts (reported, resolved, open)
- Attendance rate
- Shift counts (worked, missed)
- Average response time
- Performance score
- Last activity timestamp

### UnitPerformanceReport
Aggregates performance data for a unit:
- Unit ID and name
- List of member metrics
- Summary statistics
- Report timestamp

### PerformanceSummary
Contains aggregate statistics:
- Total tasks and incidents
- Average attendance and response time
- Highest and lowest performers

## Implementation Details

### Repository Layer
The repository layer (`performance_repository.go`) handles:
- Querying incidents by user and date range
- Querying shifts by user and date range
- Calculating derived metrics (attendance, response time)
- Aggregating unit-level statistics

### Usecase Layer
The usecase layer (`performance_usecase.go`) handles:
- Business logic and validation
- Authorization checks
- Date range defaults and validation
- Orchestrating repository calls

### API Layer
The API layer (`performance_handler.go`) handles:
- HTTP request parsing
- Parameter validation
- Authorization enforcement
- Response formatting

## Usage Examples

### Get a member's performance for the last 30 days
```bash
curl -X GET "http://localhost:8080/api/v1/performance/members/5" \
  -H "Authorization: Bearer <token>"
```

### Get a unit's performance for a specific date range
```bash
curl -X GET "http://localhost:8080/api/v1/performance/units/2?start_date=2025-01-01&end_date=2025-01-31" \
  -H "Authorization: Bearer <token>"
```

### Get all units' performance
```bash
curl -X GET "http://localhost:8080/api/v1/performance/all-units" \
  -H "Authorization: Bearer <token>"
```

## Future Enhancements

1. **Task Integration**: Integrate with task management system for task-related metrics
2. **Caching**: Implement caching for frequently accessed reports
3. **Scheduled Reports**: Generate and email performance reports on a schedule
4. **Performance Trends**: Track performance trends over time with historical data
5. **Custom Metrics**: Allow admins to define custom performance metrics
6. **Alerts**: Alert unit heads when member performance drops below thresholds
7. **Export**: Export performance reports in CSV/PDF formats
8. **Comparison**: Compare performance across units and time periods

## Testing

To test the performance endpoints:

1. Ensure the database is populated with incident and shift data
2. Use the provided curl examples above
3. Verify the response structure matches the documented format
4. Test with different date ranges and user IDs
5. Test authorization by using tokens with different roles

## Troubleshooting

### No data returned
- Check that the user has incidents or shifts in the specified date range
- Verify the user ID exists in the system
- Check that the date range is correct

### Authorization errors
- Ensure the user token is valid
- Verify the user has the appropriate role (Gideon, Admin, or Unit Head)
- For Unit Heads, ensure they are assigned as the head of the unit

### Performance issues
- Consider implementing caching for frequently accessed reports
- Optimize database queries with appropriate indexes
- Consider pagination for large result sets
