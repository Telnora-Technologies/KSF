package usecase

// Checks before you act. Between the summary and the Yes, the Assistant tells the Admin what is
// worth knowing about THIS action: a Gideon who already commands something else, a person who is
// already on the roster, an operation with nobody on it, someone who never allowed notifications.
// A warning never blocks anything (the Admin decides); an action that would be refused anyway says
// so up front instead of failing after the Yes. Warnings are read-only.

import (
	"fmt"
	"strings"
	"time"

	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	tcUsecase "github.com/ksf-service/pkg/traffic_control/usecase"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

// warners maps an action to its checks; each returns plain sentences (no "Warning:" prefix).
var warners = map[string]func(db *gorm.DB, f fields) []string{
	"assign-gideon":       warnAssignGideon,
	"add-roster":          warnAddRoster,
	"add-to-teams":        warnAddRoster,
	"reset-password":      warnResetPassword,
	"change-operation":    warnChangeOperation,
	"ask-routine-check":   warnAskRoutineCheck,
	"create-operation":    warnCreateOperation,
	"add-user":            warnAddUser,
	"send-broadcast":      warnBroadcast,
	"assign-zone-officer": warnZoneOfficer,
	"set-venue-pin":       warnVenuePin,
}

// warningLines runs the action's checks and writes them for the summary.
func warningLines(db *gorm.DB, flowID string, f fields) []string {
	fn, ok := warners[flowID]
	if !ok {
		return nil
	}
	var out []string
	for _, w := range fn(db, f) {
		if strings.TrimSpace(w) != "" {
			out = append(out, "Warning: "+w)
		}
	}
	return out
}

// hasPhone says the person has a phone registered for notifications.
func hasPhone(db *gorm.DB, userID uint) bool {
	if !db.Migrator().HasTable("push_tokens") {
		return true // cannot tell: say nothing
	}
	var n int64
	db.Table("push_tokens").Where("user_id = ?", userID).Count(&n)
	return n > 0
}

func noPhoneWarning(db *gorm.DB, personID string) string {
	id, ok := num(personID)
	if !ok || hasPhone(db, id) {
		return ""
	}
	return plainName(db, personID) + " has no phone registered for notifications yet, so they will not be told straight away. They see it when they next open the app."
}

type opBrief struct {
	ID        uint
	Name      string
	Status    string
	EventDate string
	EndDate   *string
	GideonID  uint
	Venue     string
}

func loadOp(db *gorm.DB, id string) (opBrief, bool) {
	n, ok := num(id)
	if !ok {
		return opBrief{}, false
	}
	var rows []opBrief
	db.Table("operations").Select("id, name, status, event_date, end_date, gideon_id, venue").Where("id = ?", n).Limit(1).Scan(&rows)
	if len(rows) == 0 {
		return opBrief{}, false
	}
	return rows[0], true
}

func daysOverlap(a, b opBrief) bool {
	last := func(o opBrief) string {
		if o.EndDate != nil && *o.EndDate != "" && *o.EndDate > o.EventDate {
			return *o.EndDate
		}
		return o.EventDate
	}
	return a.EventDate <= last(b) && b.EventDate <= last(a)
}

func warnAssignGideon(db *gorm.DB, f fields) []string {
	var w []string
	op, ok := loadOp(db, f["operation"])
	pid, pok := num(f["person"])
	if !ok || !pok {
		return nil
	}
	if op.GideonID != 0 && op.GideonID != pid {
		var g struct{ Firstname, Lastname string }
		db.Raw(`SELECT firstname AS firstname, lastname AS lastname FROM users WHERE id = ?`, op.GideonID).Scan(&g)
		w = append(w, fmt.Sprintf("%s already has a Gideon, %s. They will be replaced.", op.Name, strings.TrimSpace(g.Firstname+" "+g.Lastname)))
	}
	var others []opBrief
	db.Table("operations").Select("id, name, status, event_date, end_date, gideon_id").
		Where("gideon_id = ? AND id <> ? AND status IN ?", pid, op.ID, []string{opModel.OperationStatusActive, opModel.OperationStatusScheduled}).Scan(&others)
	for _, o := range others {
		switch {
		case o.Status == opModel.OperationStatusActive:
			w = append(w, fmt.Sprintf("%s already commands %q, which is running. A Gideon commands one operation at a time, so this will be refused.", plainName(db, f["person"]), o.Name))
		case daysOverlap(op, o):
			w = append(w, fmt.Sprintf("%s is already Gideon of %q, which is scheduled on the same day(s). This will be refused.", plainName(db, f["person"]), o.Name))
		}
	}
	if op.Status == opModel.OperationStatusScheduled {
		w = append(w, op.Name+" has not started yet: the Gideon powers begin when it starts.")
	}
	w = append(w, noPhoneWarning(db, f["person"]))
	return w
}

func warnAddRoster(db *gorm.DB, f fields) []string {
	var w []string
	op, ok := loadOp(db, f["operation"])
	pid, pok := num(f["person"])
	if !ok || !pok {
		return nil
	}
	var roles []string
	db.Table("special_role_assignments").Where("operation_id = ? AND user_id = ?", op.ID, pid).Pluck("role", &roles)
	if len(roles) > 0 {
		labels := make([]string, 0, len(roles))
		for _, r := range roles {
			labels = append(labels, roleLabel(r))
		}
		w = append(w, fmt.Sprintf("%s is already on %s as %s.", plainName(db, f["person"]), op.Name, strings.Join(labels, " and ")))
	}
	if f["lead"] == "yes" && f["role"] != "" {
		var lead struct{ Firstname, Lastname string }
		db.Raw(`SELECT u.firstname AS firstname, u.lastname AS lastname FROM special_role_assignments s JOIN users u ON u.id = s.user_id
			WHERE s.operation_id = ? AND s.role = ? AND s.is_lead = ? AND s.user_id <> ? LIMIT 1`, op.ID, f["role"], true, pid).Scan(&lead)
		if name := strings.TrimSpace(lead.Firstname + " " + lead.Lastname); name != "" {
			w = append(w, fmt.Sprintf("%s is the current %s team lead and will stop being lead.", name, roleLabel(f["role"])))
		}
	}
	if op.Status == opModel.OperationStatusScheduled {
		w = append(w, op.Name+" has not started yet: their team access begins when it starts.")
	}
	w = append(w, noPhoneWarning(db, f["person"]))
	return w
}

func warnResetPassword(db *gorm.DB, f fields) []string {
	pid, ok := num(f["person"])
	if !ok {
		return nil
	}
	var w []string
	var roles []string
	db.Table("user_roles").Joins("JOIN roles ON roles.id = user_roles.role_id").Where("user_roles.user_id = ?", pid).Pluck("roles.name", &roles)
	for _, r := range roles {
		if r == "admin" {
			w = append(w, plainName(db, f["person"])+" is an Admin. Their password gives full control, so only hand the new one to them.")
			break
		}
	}
	var gid []string
	db.Table("operations").Where("gideon_id = ? AND status = ?", pid, opModel.OperationStatusActive).Pluck("name", &gid)
	if len(gid) > 0 {
		w = append(w, fmt.Sprintf("%s is commanding %s right now; signing them out will interrupt that.", plainName(db, f["person"]), gid[0]))
	}
	var who struct{ LastLogin *time.Time }
	db.Table("users").Select("last_login").Where("id = ?", pid).Scan(&who)
	if who.LastLogin == nil {
		w = append(w, "They have never signed in. If they have not yet been given their first password, this is the one they will use.")
	}
	return w
}

func warnChangeOperation(db *gorm.DB, f fields) []string {
	op, ok := loadOp(db, f["operation"])
	if !ok {
		return nil
	}
	var w []string
	var rostered, checked int64
	db.Table("special_role_assignments").Where("operation_id = ?", op.ID).Distinct("user_id").Count(&rostered)
	if db.Migrator().HasTable("attendances") {
		db.Table("attendances").Where("operation_id = ? AND day = ? AND checked_out_at IS NULL", op.ID, attendanceModel.DayKey(time.Now())).Distinct("user_id").Count(&checked)
	}
	var openInc int64
	if db.Migrator().HasTable("incidents") {
		db.Table("incidents").Where("operation_id = ? AND archived = ? AND LOWER(status) IN ?", op.ID, false, []string{"open", "in progress"}).Count(&openInc)
	}
	switch f["action"] {
	case "end", "cancel", "archive":
		if op.Status == opModel.OperationStatusActive {
			if checked > 0 {
				w = append(w, fmt.Sprintf("%d people are checked in on %s right now.", checked, op.Name))
			}
			if openInc > 0 {
				w = append(w, fmt.Sprintf("%d incident(s) on %s are still open.", openInc, op.Name))
			}
		}
		if rostered > 0 && f["action"] != "end" {
			w = append(w, fmt.Sprintf("%s people on the roster will be told.", peopleCount(int(rostered))))
		}
	case "start":
		if op.GideonID == 0 {
			w = append(w, op.Name+" has no Gideon yet.")
		}
		if rostered == 0 {
			w = append(w, op.Name+" has nobody on its roster.")
		}
	}
	return w
}

func warnAskRoutineCheck(db *gorm.DB, f fields) []string {
	oid, ok := num(f["operation"])
	if !ok {
		return nil
	}
	var w []string
	var rostered int64
	db.Table("special_role_assignments").Where("operation_id = ?", oid).Distinct("user_id").Count(&rostered)
	if rostered == 0 {
		w = append(w, opName(db, f["operation"])+" has nobody on its roster, so nobody will be asked.")
	}
	if db.Migrator().HasTable("routine_check_requests") {
		var last time.Time
		var rows []time.Time
		db.Table("routine_check_requests").Where("operation_id = ? AND created_at > ?", oid, time.Now().Add(-2*time.Hour)).Order("created_at DESC").Limit(1).Pluck("created_at", &rows)
		if len(rows) > 0 {
			last = rows[0]
			w = append(w, fmt.Sprintf("A routine check was already asked on this operation at %s. Asking again sends everyone another notification.", last.In(timeutil.WAT).Format("3:04 pm")))
		}
	}
	return w
}

func warnCreateOperation(db *gorm.DB, f fields) []string {
	date := f["date"]
	venue := strings.ToLower(strings.TrimSpace(f["venue"]))
	if date == "" || venue == "" {
		return nil
	}
	var others []opBrief
	db.Table("operations").Select("id, name, status, event_date, end_date, venue").
		Where("status IN ? AND LOWER(venue) = ?", []string{opModel.OperationStatusActive, opModel.OperationStatusScheduled}, venue).Scan(&others)
	mine := opBrief{EventDate: date}
	if e := f["end_date"]; e != "" && e != "-" {
		mine.EndDate = &e
	}
	var w []string
	for _, o := range others {
		if daysOverlap(mine, o) {
			w = append(w, fmt.Sprintf("%q is already planned at this venue on an overlapping day.", o.Name))
		}
	}
	return w
}

func warnAddUser(db *gorm.DB, f fields) []string {
	phone := strings.TrimSpace(f["phone"])
	if phone == "" || phone == "-" {
		return nil
	}
	var rows []struct{ Firstname, Lastname string }
	db.Table("users").Select("firstname, lastname").Where("contact = ? AND deleted_at IS NULL", phone).Limit(1).Scan(&rows)
	if len(rows) > 0 {
		return []string{fmt.Sprintf("The phone number %s is already on the account of %s.", phone, strings.TrimSpace(rows[0].Firstname+" "+rows[0].Lastname))}
	}
	return nil
}

func warnZoneOfficer(db *gorm.DB, f fields) []string {
	pid, ok := num(f["person"])
	if !ok || !db.Migrator().HasTable("zone_officer_assignments") {
		return nil
	}
	var cur []string
	db.Table("zone_officer_assignments").Select("parking_zones.name").
		Joins("JOIN parking_zones ON parking_zones.id = zone_officer_assignments.zone_id").
		Where("zone_officer_assignments.officer_id = ? AND zone_officer_assignments.is_active = ?", pid, true).Pluck("parking_zones.name", &cur)
	var w []string
	// Only a person who holds the Traffic Unit role can be put on a zone: say so before the Yes.
	if eligible, err := tcUsecase.GetEligibleZoneOfficers(); err == nil {
		ok := false
		for _, u := range eligible {
			if u.ID == pid {
				ok = true
				break
			}
		}
		if !ok {
			w = append(w, plainName(db, f["person"])+" does not hold the Traffic Unit role, so this will be refused. Put them on a roster as Traffic Unit first.")
		}
	}
	if len(cur) > 0 && cur[0] != zoneName(db, f["zone"]) {
		w = append(w, fmt.Sprintf("%s is on %s now and will be moved: an officer covers one zone at a time.", plainName(db, f["person"]), cur[0]))
	}
	w = append(w, noPhoneWarning(db, f["person"]))
	return w
}

func warnVenuePin(db *gorm.DB, f fields) []string {
	op, ok := loadOp(db, f["operation"])
	if !ok {
		return nil
	}
	var w []string
	var has int64
	db.Table("operations").Where("id = ? AND venue_latitude IS NOT NULL", op.ID).Count(&has)
	if has > 0 {
		w = append(w, op.Name+" already has a venue pin. This replaces it.")
	}
	if r, ok := num(f["radius"]); ok && r > 1000 {
		w = append(w, "A radius over 1000 metres is very wide: people far from the venue will still count as at the venue.")
	}
	return w
}

func warnBroadcast(db *gorm.DB, f fields) []string {
	n := broadcastAudienceSize(db, f)
	switch {
	case n == 0:
		return []string{"Nobody active matches this audience, so nobody would receive it."}
	case n > 50:
		return []string{fmt.Sprintf("This reaches about %d people.", n)}
	}
	return nil
}

// plainName is a person's name without the "(username)" the buttons carry.
func plainName(db *gorm.DB, id string) string {
	n := personName(db, id)
	if i := strings.LastIndex(n, " ("); i > 0 {
		return n[:i]
	}
	return n
}
