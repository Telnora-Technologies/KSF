package usecase

import (
	"errors"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	attendanceUsecase "github.com/ksf-service/pkg/attendance/usecase"
	"github.com/ksf-service/pkg/operation_map/model"
	presenceUsecase "github.com/ksf-service/pkg/presence/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/geo"
)

const operationActive = "active" // operations.status of a running operation

// openShiftWindow: how far back a still-open check-in counts (a shift is never longer).
const openShiftWindow = 36 * time.Hour

// GetOperationMap builds the map of one operation for the person asking:
//   - Admin and M&E: everyone on the operation, plus its incidents;
//   - the operation's own Gideon: the same;
//   - a team lead on the operation: themselves and their own team, plus the
//     operation's incidents (names, roles and positions only, never contact
//     details), while the operation is running;
//   - any other person on the operation: only themselves, and no incidents;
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
		// Only people who are on the operation may open its map, and only while it
		// is running; what they see of others is narrowed further below.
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
	}
	// A finished operation's map is closed to everyone but Admin (owner decision
	// 2026-10-05): positions are only shared while an operation is running.
	if op.Status != operationActive && !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return model.OperationMap{}, errors.New("this operation is not running, so its map is closed")
	}

	// The roles the viewer leads on this operation: a team lead sees check-in details
	// of their own team only (owner decision 2026-10-05).
	ledRoles := map[string]bool{}
	for _, m := range members {
		if m.UserID == actor.ID && m.IsLead {
			ledRoles[m.Role] = true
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

	// Owner decision 2026-10-05 (replacing the earlier "everybody sees everybody"):
	// positions are shown to Admin, M&E and the operation's Gideon for everybody; a
	// team lead sees their own team; an ordinary member sees only themselves.
	if !seesAll {
		visible := unique[:0:0]
		for _, m := range unique {
			if m.UserID == actor.ID || ledRoles[m.Role] {
				visible = append(visible, m)
			}
		}
		unique = visible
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
		// Today's check-ins, plus any still open from a shift that ran past midnight.
		if err := db.Where("operation_id = ? AND user_id IN ? AND checked_in_at >= ? AND (day = ? OR checked_out_at IS NULL)", operationID, ids, time.Now().Add(-openShiftWindow), day).Order("checked_in_at ASC").Find(&checks).Error; err != nil {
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
		if c, ok := checkByUser[m.UserID]; ok && attendanceUsecase.CheckInDetailsVisible(actor, m.UserID, m.Role, op.GideonID, ledRoles) {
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

	// A team lead on this operation sees its incidents too (owner decision 2026-10-05,
	// so they can use "who is closest").
	actorIsLead := false
	for _, m := range unique {
		if m.UserID == actor.ID && m.IsLead {
			actorIsLead = true
		}
	}
	if seesAll || actorIsLead {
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

// nearestMaxAge: a position older than this is too stale to send someone on.
const nearestMaxAge = 15 * time.Minute

// GetNearestResponders lists the people checked in on an incident's operation
// (roster and Gideon, today, not checked out) nearest to the incident first.
// Who may ask: Admin, M&E, the operation's Gideon and its team leads. An
// incident on no operation can only be asked about by Admin and M&E, since
// there is no team to pick from.
func GetNearestResponders(actor userModel.Users, incidentID uint) (model.NearestResponders, error) {
	db := database.GetDB()
	var inc struct {
		ID          uint
		OperationID *uint
		Latitude    *float64
		Longitude   *float64
		Address     string
	}
	if err := db.Table("incidents").
		Select("incidents.id AS id, incidents.operation_id AS operation_id, incident_locations.latitude AS latitude, incident_locations.longitude AS longitude, incident_locations.address AS address").
		Joins("LEFT JOIN incident_locations ON incident_locations.id = incidents.incident_location_id").
		Where("incidents.id = ?", incidentID).Scan(&inc).Error; err != nil {
		return model.NearestResponders{}, exception.HandleDBError(err)
	}
	if inc.ID == 0 {
		return model.NearestResponders{}, errors.New("incident not found")
	}

	var opID uint
	if inc.OperationID != nil {
		opID = *inc.OperationID
	}
	seesAllTeams, ledRoles, allowed := detailScope(actor, opID)
	if !allowed {
		if opID == 0 {
			return model.NearestResponders{}, errors.New("you may not see this")
		}
		return model.NearestResponders{}, errors.New("only Admin, M&E, the operation's Gideon and its team leads can see who is closest")
	}
	if inc.Latitude == nil || inc.Longitude == nil || (*inc.Latitude == 0 && *inc.Longitude == 0) {
		return model.NearestResponders{}, errors.New("this incident has no location, so nobody can be measured against it")
	}
	out := model.NearestResponders{IncidentID: inc.ID, Latitude: *inc.Latitude, Longitude: *inc.Longitude, Address: inc.Address, Responders: []model.Responder{}}
	if opID == 0 {
		return out, nil
	}

	type row struct {
		UserID    uint
		Role      string
		IsLead    bool
		Firstname string
		Lastname  string
		Latitude  *float64
		Longitude *float64
		UpdatedAt *time.Time
	}
	var rows []row
	// The roster and the Gideon, checked in today and not out.
	if err := db.Raw(`SELECT p.user_id AS user_id, p.role AS role, p.is_lead AS is_lead,
			users.firstname AS firstname, users.lastname AS lastname,
			cl.latitude AS latitude, cl.longitude AS longitude, cl.updated_at AS updated_at
		FROM (
			SELECT user_id, role, is_lead FROM special_role_assignments WHERE operation_id = ?
			UNION ALL
			SELECT gideon_id, 'gideon', false FROM operations WHERE id = ? AND gideon_id <> 0
		) p
		JOIN attendances a ON a.user_id = p.user_id AND a.operation_id = ? AND a.checked_in_at >= ? AND a.checked_out_at IS NULL
		JOIN users ON users.id = p.user_id
		LEFT JOIN current_locations cl ON cl.id = users.current_location_id`,
		opID, opID, opID, time.Now().Add(-openShiftWindow)).Scan(&rows).Error; err != nil {
		return model.NearestResponders{}, exception.HandleDBError(err)
	}

	online := presenceUsecase.OnlineSet()
	now := time.Now()
	seen := map[uint]bool{}
	for _, r := range rows {
		if seen[r.UserID] {
			continue
		}
		// A team lead sees their own team only (same limit as the map). A person on
		// two roles is judged on each row, so one role outside the lead's team does
		// not hide them when another role is inside it.
		if !seesAllTeams && !ledRoles[r.Role] {
			continue
		}
		seen[r.UserID] = true
		if r.Latitude == nil || r.Longitude == nil || r.UpdatedAt == nil || now.Sub(*r.UpdatedAt) > nearestMaxAge {
			out.NoRecentPosition++
			continue
		}
		out.Responders = append(out.Responders, model.Responder{
			UserID:     r.UserID,
			Name:       strings.TrimSpace(r.Firstname + " " + r.Lastname),
			Role:       r.Role,
			IsLead:     r.IsLead,
			DistanceM:  math.Round(geo.HaversineMeters(*inc.Latitude, *inc.Longitude, *r.Latitude, *r.Longitude)),
			Online:     online[r.UserID],
			LastSeenAt: *r.UpdatedAt,
			MinutesAgo: int(now.Sub(*r.UpdatedAt).Minutes()),
		})
	}
	sort.SliceStable(out.Responders, func(i, j int) bool { return out.Responders[i].DistanceM < out.Responders[j].DistanceM })
	return out, nil
}

// canSeeOperationDetail: Admin, M&E, the operation's Gideon and its team leads
// may see the more sensitive views (who is closest, movement trails).
func canSeeOperationDetail(actor userModel.Users, opID uint) bool {
	_, _, ok := detailScope(actor, opID)
	return ok
}

// detailScope says how far the person's view reaches on one operation: everybody
// (Admin, M&E, the operation's Gideon) or only the teams they lead (a team lead -
// the roles in ledRoles); ok is false when they may not use these views at all.
func detailScope(actor userModel.Users, opID uint) (all bool, ledRoles map[string]bool, ok bool) {
	if userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) || userUsecase.CallerHasRole(actor, userModel.ROLE_MONITORING) {
		return true, nil, true
	}
	if opID == 0 {
		return false, nil, false
	}
	db := database.GetDB()
	var isGideon int64
	db.Table("operations").Where("id = ? AND gideon_id = ?", opID, actor.ID).Count(&isGideon)
	if isGideon > 0 {
		return true, nil, true
	}
	var roles []string
	db.Table("special_role_assignments").Select("role").Where("operation_id = ? AND user_id = ? AND is_lead = true", opID, actor.ID).Scan(&roles)
	if len(roles) == 0 {
		return false, nil, false
	}
	ledRoles = map[string]bool{}
	for _, r := range roles {
		ledRoles[r] = true
	}
	return false, ledRoles, true
}

// GetTrail returns where a person has been on a running operation: the saved
// positions from their check-in today (or the last windowMinutes, whichever is
// later - 0 means since check-in) up to now, or up to their check-out. Only for
// people checked in on the operation today, and only to those who may see it.
func GetTrail(actor userModel.Users, operationID, userID uint, windowMinutes int) (model.Trail, error) {
	db := database.GetDB()
	seesAllTeams, ledRoles, allowed := detailScope(actor, operationID)
	if !allowed {
		return model.Trail{}, errors.New("only Admin, M&E, the operation's Gideon and its team leads can see movement trails")
	}
	var op struct {
		Status   string
		GideonID uint
	}
	if err := db.Table("operations").Select("status, gideon_id").Where("id = ?", operationID).Scan(&op).Error; err != nil {
		return model.Trail{}, exception.HandleDBError(err)
	}
	if op.Status == "" {
		return model.Trail{}, errors.New("operation not found")
	}
	if op.Status != operationActive {
		return model.Trail{}, errors.New("this operation is not running, so its trails are closed")
	}
	var onIt int64
	db.Raw(`SELECT (SELECT COUNT(*) FROM special_role_assignments WHERE operation_id = ? AND user_id = ?)
		+ (SELECT COUNT(*) FROM operations WHERE id = ? AND gideon_id = ?)`, operationID, userID, operationID, userID).Scan(&onIt)
	if onIt == 0 {
		return model.Trail{}, errors.New("that person is not on this operation")
	}

	// A team lead may only follow someone on a team they lead.
	if !seesAllTeams {
		var targetRoles []string
		db.Table("special_role_assignments").Select("role").Where("operation_id = ? AND user_id = ?", operationID, userID).Scan(&targetRoles)
		inTeam := false
		for _, r := range targetRoles {
			if ledRoles[r] {
				inTeam = true
			}
		}
		if !inTeam {
			return model.Trail{}, errors.New("a team lead can only see the trail of someone on their own team")
		}
	}

	// The latest check-in in the last 36 h - today's, or a shift still open past midnight.
	var att attendanceModel.Attendance
	if err := db.Where("operation_id = ? AND user_id = ? AND checked_in_at >= ?", operationID, userID, time.Now().Add(-openShiftWindow)).Order("checked_in_at DESC").First(&att).Error; err != nil {
		return model.Trail{}, errors.New("that person has not checked in today, so there is no trail")
	}
	from := att.CheckedInAt
	if windowMinutes > 0 {
		if w := time.Now().Add(-time.Duration(windowMinutes) * time.Minute); w.After(from) {
			from = w
		}
	}
	to := time.Now()
	if att.CheckedOutAt != nil {
		to = *att.CheckedOutAt
	}

	var who struct{ Firstname, Lastname string }
	db.Table("users").Select("firstname, lastname").Where("id = ?", userID).Scan(&who)
	role := string(userModel.ROLE_GIDEON)
	var rr string
	if err := db.Table("special_role_assignments").Select("role").Where("operation_id = ? AND user_id = ?", operationID, userID).Limit(1).Scan(&rr).Error; err == nil && rr != "" {
		role = rr
	}

	var hist []userModel.LocationHistory
	if err := db.Where("user_id = ? AND created_at >= ? AND created_at <= ? AND latitude <> 0", userID, from, to).
		Order("created_at").Limit(2000).Find(&hist).Error; err != nil {
		return model.Trail{}, exception.HandleDBError(err)
	}
	trail := model.Trail{
		UserID: userID, Name: strings.TrimSpace(who.Firstname + " " + who.Lastname), Role: role,
		From: from, To: to, CheckedOut: att.CheckedOutAt != nil, Points: []model.TrailPoint{},
	}
	// A path since check-in starts where they checked in.
	if from.Equal(att.CheckedInAt) && (att.InLatitude != 0 || att.InLongitude != 0) {
		trail.Points = append(trail.Points, model.TrailPoint{Latitude: att.InLatitude, Longitude: att.InLongitude, At: att.CheckedInAt})
	}
	for _, h := range hist {
		trail.Points = append(trail.Points, model.TrailPoint{Latitude: h.Latitude, Longitude: h.Longitude, At: h.CreatedAt})
	}
	for i := 1; i < len(trail.Points); i++ {
		trail.LengthM += geo.HaversineMeters(trail.Points[i-1].Latitude, trail.Points[i-1].Longitude, trail.Points[i].Latitude, trail.Points[i].Longitude)
	}
	trail.LengthM = math.Round(trail.LengthM)
	return trail, nil
}