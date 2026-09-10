# Geofencing System Implementation

## Overview

A comprehensive geofencing system has been implemented for the KSF application, allowing administrators to create, manage, and monitor geographic zones with entry/exit alerts and restrictions.

## Features

### 1. **Geofence Zone Types**
- **Circle Zones**: Define circular areas with a center point and radius
- **Polygon Zones**: Define custom-shaped areas with multiple points

### 2. **Zone Properties**
- Name and description
- Active/Inactive status
- Custom color coding for map visualization
- Restricted area flagging
- Entry/exit alert configuration
- Custom notification messages

### 3. **Alert System**
- Automatic alerts when users enter or exit geofenced zones
- Alert acknowledgment system
- Historical alert tracking
- Unacknowledged alerts dashboard

### 4. **User Tracking**
- Real-time tracking of users within geofenced zones
- Entry and exit timestamps
- Current status for each user in each zone

## Backend Implementation (Go)

### Package Structure
```
backend/pkg/geofencing/
├── model/          # Data models and validation
├── repository/     # Database operations
├── usecase/        # Business logic
├── api/            # HTTP handlers
└── init/           # Initialization
```

### Database Models

#### GeofenceZone
- Supports both circle and polygon geofence types
- Contains geographic data (center coordinates, radius, or polygon points)
- Includes metadata (color, restrictions, alert settings)
- Tracks creator and creation/update times

#### GeofenceAlert
- Records entry/exit events
- Links to geofence zone and user
- Stores event location coordinates
- Tracks acknowledgment status

#### UserGeofenceStatus
- Tracks which users are currently inside which geofences
- Records entry and exit times
- Maintains real-time status

### API Endpoints

#### Zone Management (Admin)
- `POST /api/v1/geofencing/zones` - Create geofence zone
- `GET /api/v1/geofencing/zones` - Get all geofence zones
- `GET /api/v1/geofencing/zones/active` - Get active zones
- `GET /api/v1/geofencing/zones/{id}` - Get specific zone
- `PUT /api/v1/geofencing/zones/{id}` - Update zone
- `DELETE /api/v1/geofencing/zones/{id}` - Delete zone

#### Location Checking
- `POST /api/v1/geofencing/check` - Check which zones a location is within
- `POST /api/v1/geofencing/check-alerts` - Check location and trigger alerts

#### Alert Management
- `GET /api/v1/geofencing/alerts/geofence/{id}` - Get alerts for a zone
- `GET /api/v1/geofencing/alerts/user/{id}` - Get alerts for a user
- `GET /api/v1/geofencing/alerts/unacknowledged` - Get all unacknowledged alerts
- `PUT /api/v1/geofencing/alerts/{id}/acknowledge` - Acknowledge an alert

#### User Status
- `GET /api/v1/geofencing/zones/{id}/users` - Get users currently in a zone
- `GET /api/v1/geofencing/zones/{id}/statuses` - Get all user statuses for a zone

### Geofencing Algorithm

#### Circle Detection
Uses the **Haversine formula** to calculate the distance between two points on Earth:
```
distance = 2 * R * arcsin(√[sin²(Δlat/2) + cos(lat1) * cos(lat2) * sin²(Δlon/2)])
```
Where R is Earth's radius (6,371,000 meters)

#### Polygon Detection
Uses the **Ray Casting Algorithm** (point-in-polygon test):
- Casts a ray from the point to infinity
- Counts intersections with polygon edges
- Odd number of intersections = inside polygon
- Even number of intersections = outside polygon

## Frontend Implementation (React Native/Expo)

### TypeScript Types
All geofencing types are defined in `src/types/index.ts`:
- `GeofenceZone` - Main zone type
- `CreateGeofencePayload` - Creation payload
- `UpdateGeofencePayload` - Update payload
- `GeofenceAlert` - Alert type
- `UserGeofenceStatus` - User status type
- `GeoPoint` - Geographic coordinate
- `GeofenceType` - 'circle' | 'polygon'
- `GeofenceStatus` - 'active' | 'inactive'

### RTK Query Integration
All API endpoints are integrated into Redux Toolkit Query (`src/state/features/apiSlice.ts`):
- Automatic caching and invalidation
- Optimistic updates
- Real-time data synchronization
- Loading and error states

### Admin Geofencing Screen

Located at: `src/features/admin/screens/GeofencingScreen.tsx`

#### Features:
1. **Zone List View**
   - Card-based layout showing all zones
   - Color-coded indicators
   - Status badges (active/inactive, restricted)
   - Quick edit and delete actions

2. **Create/Edit Modal**
   - Full-screen modal with form sections
   - Type selector (circle vs polygon)
   - Interactive map for zone creation
   - Color picker for zone visualization
   - Alert configuration switches
   - Real-time map preview

3. **Map Integration**
   - React Native Maps (MapView)
   - Circle visualization for circular zones
   - Polygon visualization for polygon zones
   - Interactive point placement for polygons
   - Tap-to-place functionality
   - Real-time preview of zones

4. **Validation**
   - Required field validation
   - Minimum polygon points (3)
   - Radius validation for circles
   - Duplicate name prevention

### Navigation
Geofencing is accessible from:
- Admin Dashboard → "Real-Time GPS Tracking" section → "Geofencing"
- Direct route: `/(app)/geofencing`

## Usage Guide

### For Administrators

#### Creating a Circular Geofence:
1. Navigate to Admin Dashboard
2. Tap "Geofencing" under "Real-Time GPS Tracking"
3. Tap the "+" button
4. Enter zone name and description
5. Select "Circle" type
6. Set radius in meters
7. Tap on the map to set the center point
8. Choose a color for map visualization
9. Configure alert settings (entry/exit)
10. Tap "Create"

#### Creating a Polygon Geofence:
1. Navigate to Admin Dashboard
2. Tap "Geofencing" under "Real-Time GPS Tracking"
3. Tap the "+" button
4. Enter zone name and description
5. Select "Polygon" type
6. Tap on the map to add points (minimum 3 points)
7. Choose a color for map visualization
8. Configure alert settings (entry/exit)
9. Tap "Create"

#### Managing Zones:
- **Edit**: Tap the "Edit" button on any zone card
- **Delete**: Tap the "Delete" button and confirm
- **Deactivate**: Edit the zone and change status to "Inactive"

### For Developers

#### Checking User Location:
```typescript
import { useCheckUserLocationMutation } from '@/src/state/features/apiSlice'

const [checkLocation] = useCheckUserLocationMutation()

const checkUserInZones = async (userId: number, lat: number, lon: number) => {
  const zones = await checkLocation({
    user_id: userId,
    latitude: lat,
    longitude: lon,
  }).unwrap()
  
  console.log('User is in zones:', zones)
}
```

#### Triggering Alerts:
```typescript
import { useCheckAndTriggerAlertsMutation } from '@/src/state/features/apiSlice'

const [triggerAlerts] = useCheckAndTriggerAlertsMutation()

const checkAndAlert = async (userId: number, lat: number, lon: number) => {
  await triggerAlerts({
    user_id: userId,
    latitude: lat,
    longitude: lon,
  }).unwrap()
}
```

#### Getting Alerts:
```typescript
import { 
  useGetUnacknowledgedGeofenceAlertsQuery,
  useAcknowledgeGeofenceAlertMutation 
} from '@/src/state/features/apiSlice'

const { data: alerts } = useGetUnacknowledgedGeofenceAlertsQuery()
const [acknowledgeAlert] = useAcknowledgeGeofenceAlertMutation()

// Acknowledge an alert
await acknowledgeAlert(alertId).unwrap()
```

## Backend Integration

The geofencing module is automatically initialized in `backend/cmd/intialize.go`:
```go
geofencingInit.InitGeofencing(router)
```

Database tables are automatically migrated on application startup.

## Security

- All geofencing endpoints require authentication
- Admin role required for zone creation/modification
- JWT token-based authentication
- Input validation on all payloads
- SQL injection prevention via GORM

## Performance Considerations

1. **Spatial Indexing**: Consider adding spatial database indexes for large deployments
2. **Caching**: Active geofences are cached to reduce database queries
3. **Batch Processing**: Alert checking can be batched for multiple users
4. **Polygon Complexity**: Limit polygon points (recommend max 50 points)

## Future Enhancements

Potential improvements:
1. **Scheduled Zones**: Time-based zone activation
2. **Multi-level Alerts**: Different alert levels based on zone importance
3. **Heat Maps**: Visualization of user density in zones
4. **Historical Analysis**: Zone entry/exit patterns over time
5. **Bulk Import**: CSV/KML import for zones
6. **Zone Templates**: Pre-defined zone templates
7. **Notification Integration**: Push notifications for alerts
8. **Zone Hierarchies**: Parent-child zone relationships

## Testing

### Manual Testing Checklist:
- [ ] Create circular geofence
- [ ] Create polygon geofence
- [ ] Edit existing geofence
- [ ] Delete geofence
- [ ] View all geofences
- [ ] Check location against geofences
- [ ] Trigger entry alert
- [ ] Trigger exit alert
- [ ] Acknowledge alert
- [ ] View users in geofence

### API Testing:
Use Postman or similar tool to test all endpoints with proper authentication headers.

Example request:
```bash
POST /api/v1/geofencing/zones
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Restricted Area Alpha",
  "description": "High security zone",
  "type": "circle",
  "center_latitude": 5.6037,
  "center_longitude": -0.1870,
  "radius": 500,
  "color": "#FF5733",
  "is_restricted": true,
  "alert_on_entry": true,
  "alert_on_exit": false,
  "notification_msg": "You have entered a restricted area"
}
```

## Troubleshooting

### Common Issues:

1. **Map not showing**: Ensure Google Maps API key is configured in app.json
2. **Alerts not triggering**: Check that zones are active and alert settings are enabled
3. **GPS accuracy**: Mobile GPS can have 5-50m accuracy, adjust zone sizes accordingly
4. **Database errors**: Run migrations: `go run main.go migrate`

### Logs:
- Backend logs: `logs/app-[date].log`
- Frontend logs: Check React Native debugger console

## Conclusion

The geofencing system provides a robust, professional-grade solution for zone management and monitoring. It's fully integrated with the existing KSF architecture and follows best practices for both backend (Go) and frontend (React Native/Expo) development.
