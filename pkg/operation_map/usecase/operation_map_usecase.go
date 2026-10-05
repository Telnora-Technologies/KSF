package usecase

import (
	"errors"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	"github.com/ksf-service/pkg/operation_map/model"
	presenceUsecase "github.com/ksf-service/pkg/presence/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/geo"
)

const operationActive = "active" // operations.status of a running operation

// GetOperationMap builds the map of one operation for the person asking:
//   - Admin and M&E: everyone on the operation, plus its incidents;
//   - the operation's own Gideon: the same;
//   - anyone else on the operation (any role, team lead or not): everyone on it
//     - names, roles and positions only, never contact details - while the
//     operation is running, but no incidents;
//   - anyone not on the operation: refused.
func GetOperationMap(actor userModel.Users, operationID uint) (model.OperationMap, error) {
	db := database.GetDB()

	var op struct {
		ID             uint
		Name           string
		Venue          string
		Status         string
		GideonID       uint
		VenueLatitude  *float64
		VenueLongitude *float64
		VenueRadiusM   *uint
	}
	if err := db.Table("operations").
		Select("id, name, venue, status, gideon_id, venue_latitude, venue_longitude, venue_radius_m").
		Where("id = ?", operationID).Scan(&op).Error; err != nil {
		return model.OperationMap{}, exception.HandleDBError(err)
	}
	if op.ID == 0 {
		return model.OperationMap{}, errors.New("operation not found")
	}

	isAdminOrME := userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) || userUsecase.CallerHasRole(actor, userModel.ROLE_MONITORING)
	isThisGideon := op.GideonID != 0 && op.GideonID == actor.ID
	seesAll := isAdminOrME || isThisGideon

	// Everyone on the operation: its roster, plus the Gideon.
	type member struct {
		UserID uint
		Role   string
		IsLead bool
	}
	var members []member
	if err := db.Table("special_role_assignments").
		Select("user_id, role, is_lead").
		Where("operation_id = ?", operationID).Scan(&members).Error; err != nil {
		return model.OperationMap{}, exception.HandleDBError(err)
	}
	if op.GideonID != 0 {
		members = append(members, member{UserID: op.GideonID, Role: string(userModel.ROLE_GIDEON)})
	}

	if !seesAll {
		// Owner decision (2026-10-05): everybody on an operation can see where
		// everybody else on it is, team leads included - but only people who are
		// on it, and only while it is running.
		onIt := false
		for _, m := range members {
			if m.UserID == actor.ID {
				onIt = true
				break
			}
		}
		if !onIt {
			return model.OperationMap{}, errors.New("you are not on this operation")
		}
		if op.Status != operationActive {
			return model.OperationMap{}, errors.New("this operation is not running, so its map is closed")
		}
	}

	// One row per person: a person on two roles shows once (lead wins).
	seen := map[uint]int{}
	var unique []member
	for _, m := range members {
		if i, ok := seen[m.UserID]; ok {
			if m.IsLead && !unique[i].IsLead {
				unique[i] = m
			}
			continue
		}
		seen[m.UserID] = len(unique)
		unique = append(unique, m)
	}

	ids := make([]uint, 0, len(unique))
	for _, m := range unique {
		ids = append(ids, m.UserID)
	}

	type userRow struct {
		ID        uint
		Firstname string
		Lastname  string
		Username  string
		Latitude  *float64
		Longitude *float64
		Address   string
		UpdatedAt *time.Time
	}
	var users []userRow
	if len(ids) > 0 {
		if err := db.Table("users").
			Select("users.id AS id, users.firstname AS firstname, users.lastname AS lastname, users.user_name AS username, current_locations.latitude AS latitude, current_locations.longitude AS longitude, current_locations.address AS address, current_locations.updated_at AS updated_at").
			Joins("LEFT JOIN current_locations ON current_locations.id = users.current_location_id").
			Where("users.id IN ?", ids).Scan(&users).Error; err != nil {
			return model.OperationMap{}, exception.HandleDBError(err)
		}
	}
	userByID := map[uint]userRow{}
	for _, u := range users {
		userByID[u.ID] = u
	}

	// Today's check-ins on this operation.
	var checks []attendanceModel.Attendance
	day := attendanceModel.DayKey(time.Now())
	if len(ids) > 0 {
		if err := db.Where("operation_id = ? AND day = ? AND user_id IN ?", operationID, day, ids).Find(&checks).Error; err != nil {
			return model.OperationMap{}, exception.HandleDBError(err)
		}
	}
	checkByUser := map[uint]attendanceModel.Attendance{}
	for _, c := range checks {
		checkByUser[c.UserId] = c
	}

	online := presenceUsecase.OnlineSet()

	people := make([]model.Person, 0, len(unique))
	for _, m := range unique {
		u := userByID[m.UserID]
		name := strings.TrimSpace(u.Firstname + " " + u.Lastname)
		if name == "" {
			name = u.Username
		}
		p := model.Person{
			UserID:     m.UserID,
			Name:       name,
			Role:       m.Role,
			IsLead:     m.IsLead,
			Latitude:   u.Latitude,
			Longitude:  u.Longitude,
			Address:    u.Address,
			LastSeenAt: u.UpdatedAt,
			Online:     online[m.UserID],
		}
		if c, ok := checkByUser[m.UserID]; ok {
			t := c.CheckedInAt
			p.CheckedIn = true
			p.CheckedInAt = &t
			p.CheckedOut = c.CheckedOutAt != nil
			p.InDistanceM = c.InDistanceM
			p.InOutsideVenue = c.InOutsideVenue
		}
		if op.VenueLatitude != nil && op.VenueLongitude != nil && u.Latitude != nil && u.Longitude != nil {
			d := math.Round(geo.HaversineMeters(*op.VenueLatitude, *op.VenueLongitude, *u.Latitude, *u.Longitude))
			p.DistanceNowM = &d
		}
		people = append(people, p)
	}
	// Online first, then by name - a stable order for the list under the map.
	sort.SliceStable(people, func(i, j int) bool {
		if people[i].Online != people[j].Online {
			return people[i].Online
		}
		return strings.ToLower(people[i].Name) < strings.ToLower(people[j].Name)
	})

	result := model.OperationMap{
		Operation: model.OperationInfo{
			ID: op.ID, Name: op.Name, Venue: op.Venue, Status: op.Status,
			VenueLatitude: op.VenueLatitude, VenueLongitude: op.VenueLongitude, VenueRadiusM: op.VenueRadiusM,
		},
		People:    people,
		Incidents: []model.Incident{},
	}

	if seesAll {
		var incidents []model.Incident
		if err := db.Table("incidents").
			Select("incidents.id AS id, incidents.type AS type, incidents.severity AS severity, incidents.status AS status, incident_locations.latitude AS latitude, incident_locations.longitude AS longitude, incident_locations.address AS address, incidents.created_at AS created_at").
			Joins("JOIN incident_locations ON incident_locations.id = incidents.incident_location_id").
			Where("incidents.operation_id = ? AND incident_locations.latitude <> 0 AND incident_locations.longitude <> 0", operationID).
			Order("incidents.created_at DESC").Limit(200).Scan(&incidents).Error; err != nil {
			return model.OperationMap{}, exception.HandleDBError(err)
		}
		if incidents != nil {
			result.Incidents = incidents
		}
	}
	return result, nil
}
