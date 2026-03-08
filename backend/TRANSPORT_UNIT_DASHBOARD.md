# TRANSPORT UNIT DASHBOARD
(KSF Surveillance App)

## 1. UNIT OVERVIEW

The Transport Unit Dashboard is responsible for the planning, coordination, execution, and reporting of all transport-related activities for KSF programs.

This unit manages:
- route-based pickup of worshippers across the city
- vehicle allocation based on real-time confirmed attendance
- movement tracking from pickup locations to the venue
- post-program return transportation
- generation of definitive transport and attendance data

All transport decisions are driven by real-time field data, not projected assumptions.

## 2. UNIT ROLES & ACCESS LEVELS

### 2.1 Global Admin
- Full visibility across all units
- Override access where required

### 2.2 Transport Lead (Unit Head)
- Full control of the Transport Unit
- Creates and manages routes
- Assigns coordinators to routes
- Assigns vehicles to routes
- Controls pickup and return phases
- Resolves alerts
- Generates transport reports

### 2.3 Transport Operations / Dispatch
- Supports execution of transport decisions
- Updates vehicle movement statuses
- Monitors routes and alerts
- No authority to assign vehicles or close phases

### 2.4 Route Coordinators (Data Entry Only)
- Assigned to a single route
- Submit real-time field data only
- No decision-making permissions

Coordinators cannot:
- create or edit routes
- assign or request vehicles
- approve actions
- close pickup or return phases
- access reports or other routes

## 3. DASHBOARD NAVIGATION STRUCTURE

**Transport Unit Menu:**
- Command Overview
- Programs
- Routes
- Route Operations
- Fleet
- Return Operations
- Alerts
- Operations Log
- Shift & Roster
- Reports

**Coordinator Menu:**
- My Assigned Route
- Return Update

## 4. COMMAND OVERVIEW

The Command Overview provides a real-time operational view of all transport activity.

**Display Metrics:**
- Active Program
- Total Routes
- Total Expected Attendance
- Total Confirmed Live Attendance
- Total Seats Assigned
- Coverage Percentage
- Active Vehicles
- Routes Requiring Action
- Open Alerts

**Live Routes Table:**

Each row represents a route and displays:
- Route Name
- Meeting Point
- Expected Count
- Confirmed Live Count
- Seats Assigned
- Capacity Gap (Shortage/Surplus)
- Route Status
- Assigned Coordinator
- Last Update Timestamp
- Risk Indicator

## 5. PROGRAMS MODULE

All transport activity is linked to a program.

**Program Fields:**
- Program Name
- Venue Name
- Venue Address
- Pickup Window
- Return Window
- Notes

**Program Status Flow:**
- Planned
- Pickup Active
- Return Active
- Closed

Only the Transport Lead or Global Admin can change program status.

## 6. ROUTES MODULE

### Route Creation (Transport Lead)

Routes are created within the Transport Unit.

Each route includes:
- Route Name
- Meeting Point (Address + GPS)
- Pickup Time Window
- Expected Attendance (from publicity)
- Estimated time of Arrival
- Notes

Routes are created in Planned state.

### Coordinator Assignment
- One coordinator per route
- Coordinators are linked directly to routes
- Reassignment is permitted and logged

## 7. ROUTE OPERATIONS VIEW

Opening a route displays detailed operational data.

**Route Summary:**
- Expected Attendance
- Latest Confirmed Live Count
- Current Capacity Gap
- Route Status
- Assigned Coordinator
- Last Update Time

**Coordinator Data Log**

An append-only timeline showing:
- confirmed live counts
- status updates
- reported issues
- timestamps

**Vehicle Assignment Panel**

Displays:
- Assigned vehicles
- Vehicle type and capacity
- Driver information
- Vehicle status

Transport Lead actions:
- Add vehicle
- Remove vehicle
- Reassign vehicle

Transport Ops actions:
- Update vehicle movement status

## 8. VEHICLE STATUS FLOW (PICKUP)

Vehicle movement is tracked using the following states:
- Assigned
- Dispatched
- Arrived at Pickup
- Loading
- Departed Pickup
- Arrived Venue

All transitions are logged.

## 9. RETURN OPERATIONS MODULE

Handles post-program transportation.

**Return Data Inputs (Coordinator):**
- Return Expected Count
- Extra Riders Count
- Notes

**Return Calculations:**
- Total Return Demand = Return Expected + Extra Riders
- Comparison against available return capacity

**Return Vehicle Status:**
- Return Loading
- Return Departed
- Return Completed

Transport Lead assigns return vehicles as needed.

## 10. ALERTS MODULE

Alerts are automatically generated for:
- Capacity shortages
- Coordinator inactivity
- Vehicle delays
- Risk or issue flags

Each alert includes:
- severity level
- affected route or vehicle
- timestamp
- resolution status

Only the Transport Lead can resolve alerts or escalate.

## 11. OPERATIONS LOG

All actions within the Transport Unit are logged, including:
- route creation
- coordinator assignment
- vehicle assignment
- coordinator submissions
- vehicle status updates
- phase closures

Logs include:
- user
- action
- timestamp
- affected object (route, vehicle, program)

## 12. SHIFT & ROSTER MODULE

Manages duty assignments for:
- Transport Lead
- Dispatch staff
- Route coordinators

Includes:
- shift schedules
- duty notes
- optional check-in records

## 13. REPORTS MODULE

**Transport Coverage Report:**
- Attendance serviced per route
- Total transported attendance
- Capacity utilization
- Shortages encountered

**Publicity Impact Report:**
- Expected vs Confirmed attendance per route
- Route performance analysis

**Fleet Utilization Report:**
- Vehicle usage
- Fill rates
- Delays and breakdowns

Reports are viewable by Transport Lead and Admin.

## 14. COORDINATOR DASHBOARD

Coordinators access a restricted interface.

**Displays:**
- Assigned Route
- Meeting Point
- Expected Attendance (read-only)
- Last Submitted Count

**Inputs:**
- Confirmed Live Count
- Route Status
- Issue Flags
- Notes
- Return Data (when enabled)

Coordinators cannot view other routes or system-wide data.

## 15. CORE OPERATIONAL PRINCIPLE

The Transport Unit operates on the following rule:

**Field staff report facts.**
**The Transport Unit makes decisions.**

This structure ensures:
- accurate attendance tracking
- efficient vehicle allocation
- accountability
