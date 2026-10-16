package usecase

// The Assistant for everyone who is not the Admin. What a person is offered depends on their role,
// and the server checks it on every message (flowDef.Who). Every look-up here reads only what the
// person could already see in the app: it reuses the same visibility rules as the app's own lists
// (attendance, routine checks, incidents) instead of making new ones. No AI: plain rules and facts.

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	attendanceUsecase "github.com/ksf-service/pkg/attendance/usecase"
	guideUsecase "github.com/ksf-service/pkg/guide/usecase"
	incidentUsecase "github.com/ksf-service/pkg/incident/usecase"
	invUsecase "github.com/ksf-service/pkg/inventory/usecase"
	rcUsecase "github.com/ksf-service/pkg/routine_check/usecase"
	trafficUsecase "github.com/ksf-service/pkg/traffic_control/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

func isAdmin(actor userModel.Users) bool {
	return userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN)
}

// notAdmin: the personal look-ups are for everyone except the Admin (who has the full set).
func notAdmin(_ *gorm.DB, actor userModel.Users) bool { return !isAdmin(actor) }

// canSeeTeam: people the app lets see who has checked in (Gideon, team leads, M&E).
func canSeeTeam(_ *gorm.DB, actor userModel.Users) bool {
	return !isAdmin(actor) && attendanceUsecase.CanSeeCheckInList(actor)
}

type myPlace struct {
	OperationID uint
	Name        string
	Role        string
	IsLead      bool
	Gideon      bool
}

// myPlaces are the running operations a person is on: as rostered team member or lead, or as Gideon.
func myPlaces(db *gorm.DB, actor userModel.Users) []myPlace {
	var rows []myPlace
	db.Raw(`SELECT sra.operation_id AS operation_id, op.name AS name, sra.role AS role, sra.is_lead AS is_lead
		FROM special_role_assignments sra JOIN operations op ON op.id = sra.operation_id AND op.status = 'active'
		WHERE sra.user_id = ? ORDER BY op.id`, actor.ID).Scan(&rows)
	var g []myPlace
	db.Raw(`SELECT id AS operation_id, name AS name FROM operations WHERE gideon_id = ? AND status = 'active' ORDER BY id`, actor.ID).Scan(&g)
	for _, p := range g {
		p.Gideon = true
		rows = append(rows, p)
	}
	// Under a hat only the places that belong to that hat count: a field role's own roster rows, or the Gideon's
	// operations. In the Finance, Inventory, Secretariat, Admin, M&E and Transport hats there are none.
	if actor.ActingRole != "" {
		kept := rows[:0]
		for _, p := range rows {
			if (p.Gideon && actor.GideonApplies()) || (!p.Gideon && actor.RosterAppliesToRole(p.Role)) {
				kept = append(kept, p)
			}
		}
		rows = kept
	}
	return rows
}

func dayText(t time.Time) string { return t.In(timeutil.WAT).Format("Mon 2 Jan") }

// whenText is a moment as people say it: just the time when it was today, the day and time otherwise.
func whenText(t time.Time) string {
	n := time.Now().In(timeutil.WAT)
	if t.In(timeutil.WAT).Format("2006-01-02") == n.Format("2006-01-02") {
		return clock(t)
	}
	return dayText(t) + ", " + clock(t)
}

func init() {
	flows = append(flows, roleFlows()...)
}

func roleFlows() []flowDef {
	return []flowDef{
		{
			ID: "my-day", Title: "What is my day?", Who: notAdmin,
			Keywords: []string{"my day", "supposed to do", "what do i do today", "what am i doing today", "my duty", "my shift", "where am i posted", "what should i do", "my status", "am i checked in", "my operation"},
			Lookup:   lookupMyDay,
		},
		{
			ID: "my-hours", Title: "My check-ins and hours", Who: notAdmin,
			Keywords: []string{"my hours", "my check ins", "my attendance", "hours worked", "how many hours", "when did i check in", "my record"},
			Lookup:   lookupMyHours,
		},
		{
			ID: "my-venue", Title: "My venue and times", Who: notAdmin,
			Keywords: []string{"my venue", "where is the venue", "venue address", "where do i go", "what time does it end", "what time does it start", "start time", "end time"},
			Lookup:   lookupMyVenue,
		},
		{
			ID: "my-team", Title: "Who is my team lead and Gideon?", Who: notAdmin,
			Keywords: []string{"my team", "my team lead", "my lead", "my gideon", "who is my gideon", "who is in charge", "my supervisor", "who do i report to"},
			Lookup:   lookupMyTeam,
		},
		{
			ID: "why-refused", Title: "Why was my check-in refused?", Who: notAdmin,
			Keywords: []string{"why refused", "check in refused", "cannot check in", "cant check in", "check in failed", "check in not working", "not allowed to check in", "why cant i check in"},
			Lookup:   lookupWhyRefused,
		},
		{
			ID: "team-checkins", Title: "Who has checked in today?", Who: canSeeTeam,
			Keywords: []string{"who has checked in", "who checked in", "who is in", "who is on duty", "team check ins", "who is here", "who came"},
			Lookup:   lookupTeamCheckIns,
		},
		{
			ID: "my-incidents", Title: "Open incidents I can see", Who: notAdmin,
			Keywords: []string{"open incidents", "my incidents", "any incidents", "incidents today", "what incidents", "incident list"},
			Lookup:   lookupMyIncidents,
		},
		{
			ID: "zone-status", Title: "Parking zone status", Who: canSeeZones,
			Keywords: []string{"zone status", "parking zones", "parking status", "is the zone full", "how many cars", "parked cars", "which zones have room"},
			Lookup:   lookupZoneStatus,
		},
		{
			ID: "my-routine", Title: "Routine checks today", Who: notAdmin,
			Keywords: []string{"routine checks", "routine check today", "my routine", "who sent routine", "routine status"},
			Lookup:   lookupMyRoutine,
		},
	}
}

// ---------------------------------------------------------------- look-ups

func lookupMyDay(db *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	me, err := guideUsecase.GetMe(actor)
	if err != nil {
		return result{}, err
	}
	msgs := []string{}
	if me.Greeting != "" {
		msgs = append(msgs, me.Greeting)
	}
	msgs = append(msgs, me.Lines...)
	if len(me.Lines) == 0 {
		msgs = append(msgs, "You are not on a running operation right now.")
	}
	return result{Messages: msgs}, nil
}

func lookupMyHours(db *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	var rows []struct {
		Day          string
		CheckedInAt  time.Time
		CheckedOutAt *time.Time
		HoursWorked  float64
		Name         string
	}
	db.Table("attendances").
		Select("attendances.day AS day, attendances.checked_in_at AS checked_in_at, attendances.checked_out_at AS checked_out_at, attendances.hours_worked AS hours_worked, COALESCE(operations.name, '') AS name").
		Joins("LEFT JOIN operations ON operations.id = attendances.operation_id").
		Where("attendances.user_id = ? AND attendances.checked_in_at >= ?", actor.ID, time.Now().AddDate(0, 0, -14)).
		Order("attendances.checked_in_at DESC").Limit(14).Scan(&rows)
	if len(rows) == 0 {
		return result{Messages: []string{"You have no check-ins in the last 14 days."}}, nil
	}
	msgs := []string{"Your check-ins in the last 14 days:"}
	total := 0.0
	for _, r := range rows {
		line := fmt.Sprintf("• %s: in %s", dayText(r.CheckedInAt), clock(r.CheckedInAt))
		if r.CheckedOutAt != nil {
			line += fmt.Sprintf(", out %s, %.1f h", clock(*r.CheckedOutAt), r.HoursWorked)
			total += r.HoursWorked
		} else {
			line += ", not checked out"
		}
		if r.Name != "" {
			line += " (" + r.Name + ")"
		}
		msgs = append(msgs, line)
	}
	msgs = append(msgs, fmt.Sprintf("Total hours worked in this list: %.1f h.", total))
	return result{Messages: msgs}, nil
}

func lookupMyVenue(db *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	places := myPlaces(db, actor)
	if len(places) == 0 {
		return result{Messages: []string{"You are not on a running operation right now, so there is no venue to show."}}, nil
	}
	seen := map[uint]bool{}
	var msgs []string
	for _, p := range places {
		if seen[p.OperationID] {
			continue
		}
		seen[p.OperationID] = true
		var op struct {
			Name          string
			Venue         string
			EventDate     string
			StartTime     string
			EndDate       *string
			EndTime       string
			VenueLatitude *float64
			VenueRadiusM  *uint
		}
		db.Table("operations").Select("name, venue, event_date, start_time, end_date, end_time, venue_latitude, venue_radius_m").Where("id = ?", p.OperationID).Scan(&op)
		last := op.EventDate
		if op.EndDate != nil && *op.EndDate != "" {
			last = *op.EndDate
		}
		msgs = append(msgs, fmt.Sprintf("%s: venue %s.", op.Name, strings.TrimSpace(op.Venue)))
		msgs = append(msgs, fmt.Sprintf("Starts %s %s and ends %s %s (Nigerian time).", op.EventDate, op.StartTime, last, op.EndTime))
		if op.VenueLatitude != nil && op.VenueRadiusM != nil {
			msgs = append(msgs, fmt.Sprintf("You can check in once you are within %d m of the venue pin.", *op.VenueRadiusM))
		} else if op.VenueLatitude != nil {
			msgs = append(msgs, "You can check in once you are at the venue.")
		}
	}
	return result{Messages: msgs}, nil
}

func lookupMyTeam(db *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	places := myPlaces(db, actor)
	if len(places) == 0 {
		return result{Messages: []string{"You are not on a running operation right now."}}, nil
	}
	nameOf := func(id uint) string {
		var u struct{ Firstname, Lastname string }
		db.Table("users").Select("firstname, lastname").Where("id = ?", id).Scan(&u)
		return strings.TrimSpace(u.Firstname + " " + u.Lastname)
	}
	var msgs []string
	seen := map[string]bool{}
	for _, p := range places {
		key := fmt.Sprintf("%d-%s-%t", p.OperationID, p.Role, p.Gideon)
		if seen[key] {
			continue
		}
		seen[key] = true
		var gid uint
		db.Table("operations").Select("gideon_id").Where("id = ?", p.OperationID).Scan(&gid)
		if p.Gideon {
			var n int64
			db.Table("special_role_assignments").Where("operation_id = ?", p.OperationID).Distinct("user_id").Count(&n)
			msgs = append(msgs, fmt.Sprintf("%s: you are the Gideon. %d people are on the roster.", p.Name, n))
			continue
		}
		line := p.Name + ": "
		if gid != 0 {
			line += "your Gideon is " + nameOf(gid) + ". "
		} else {
			line += "no Gideon has been assigned yet. "
		}
		var leads []uint
		db.Table("special_role_assignments").Where("operation_id = ? AND role = ? AND is_lead = ?", p.OperationID, p.Role, true).Pluck("user_id", &leads)
		var names []string
		for _, id := range leads {
			if id != actor.ID {
				names = append(names, nameOf(id))
			}
		}
		switch {
		case p.IsLead:
			line += "You are the team lead of " + roleWord(p.Role) + "."
		case len(names) > 0:
			line += "Your team lead is " + strings.Join(names, " and ") + "."
		default:
			line += "Your team has no team lead yet."
		}
		var n int64
		db.Table("special_role_assignments").Where("operation_id = ? AND role = ?", p.OperationID, p.Role).Count(&n)
		line += fmt.Sprintf(" Your team (%s) has %d people.", roleWord(p.Role), n)
		msgs = append(msgs, line)
	}
	return result{Messages: msgs}, nil
}

func roleWord(r string) string { return strings.ReplaceAll(r, "_", " ") }

var refusedAdvice = map[string]string{
	"outside_venue": "Go to the venue (inside the circle) and try again.",
	"weak_signal":   "Step outside or near a window so the GPS is clearer, then try again.",
	"mock_location": "Turn off any fake-location app, then try again.",
	"wrong_phone":   "Use the phone you first checked in with. If you have a new phone, ask your Admin to reset your phone.",
	"not_verified":  "That was an older rule about fingerprints and no longer applies. Go to the venue and try again.",
}

func lookupWhyRefused(db *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	if !db.Migrator().HasTable("check_attempts") {
		return result{Messages: []string{"I see no refused check-ins for you."}}, nil
	}
	var rows []struct {
		CreatedAt time.Time
		Kind      string
		Reason    string
		Message   string
	}
	db.Table("check_attempts").Select("created_at, kind, reason, message").
		Where("user_id = ? AND created_at >= ?", actor.ID, time.Now().AddDate(0, 0, -3)).Order("created_at DESC").Limit(3).Scan(&rows)
	if len(rows) == 0 {
		return result{Messages: []string{"I see no refused check-ins for you in the last 3 days.", "If a check-in will not go through, tell me what the message says."}}, nil
	}
	msgs := []string{"Your latest refused attempts:"}
	for _, r := range rows {
		msgs = append(msgs, fmt.Sprintf("• %s, check-%s: %s", dayText(r.CreatedAt)+" "+clock(r.CreatedAt), r.Kind, r.Message))
	}
	if adv, ok := refusedAdvice[rows[0].Reason]; ok {
		msgs = append(msgs, "What to do: "+adv)
	}
	return result{Messages: msgs}, nil
}

func lookupTeamCheckIns(db *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	views, err := attendanceUsecase.List(actor, 0, "")
	if err != nil {
		return result{}, err
	}
	if len(views) == 0 {
		return result{Messages: []string{"Nobody you can see has checked in today yet."}}, nil
	}
	msgs := []string{fmt.Sprintf("%d check-in(s) today:", len(views))}
	for i, v := range views {
		if i >= 25 {
			msgs = append(msgs, fmt.Sprintf("…and %d more.", len(views)-25))
			break
		}
		line := fmt.Sprintf("• %s %s: in %s", v.Firstname, v.Lastname, whenText(v.CheckedInAt))
		if v.CheckedOutAt != nil {
			line += ", out " + whenText(*v.CheckedOutAt)
		}
		if v.OperationName != "" {
			line += " (" + v.OperationName + ")"
		}
		msgs = append(msgs, line)
	}
	return result{Messages: msgs}, nil
}

func sevRank(s string) int {
	switch strings.ToLower(s) {
	case "critical":
		return 0
	case "high":
		return 1
	case "medium":
		return 2
	}
	return 3
}

func lookupMyIncidents(db *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	all, err := incidentUsecase.GetIncidents(actor)
	if err != nil {
		return result{}, err
	}
	type row struct{ title, sev, status string }
	var open []row
	for _, i := range all {
		st := strings.ToLower(i.Status)
		if i.Archived || (st != "open" && st != "in progress") {
			continue
		}
		open = append(open, row{i.Title, i.Severity, i.Status})
	}
	if len(open) == 0 {
		return result{Messages: []string{"There are no open incidents that you can see."}}, nil
	}
	sort.SliceStable(open, func(a, b int) bool { return sevRank(open[a].sev) < sevRank(open[b].sev) })
	msgs := []string{fmt.Sprintf("%d open incident(s) you can see:", len(open))}
	for i, r := range open {
		if i >= 8 {
			msgs = append(msgs, fmt.Sprintf("…and %d more.", len(open)-8))
			break
		}
		msgs = append(msgs, fmt.Sprintf("• %s: %s (%s)", strings.ToUpper(r.sev), r.title, r.status))
	}
	return result{Messages: msgs}, nil
}

func lookupMyRoutine(db *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	views, err := rcUsecase.List(actor, 0, "", "")
	if err != nil {
		return result{}, err
	}
	if len(views) == 0 {
		return result{Messages: []string{"No routine checks have been sent today that you can see."}}, nil
	}
	issues := 0
	for _, v := range views {
		if v.Status == "issue" {
			issues++
		}
	}
	msgs := []string{fmt.Sprintf("%d routine check(s) today, %d reported an issue.", len(views), issues)}
	for i, v := range views {
		if i >= 10 {
			break
		}
		msgs = append(msgs, fmt.Sprintf("• %s %s: %s (%s)", v.Firstname, v.Lastname, v.Status, clock(v.CreatedAt)))
	}
	return result{Messages: msgs}, nil
}

// ---------------------------------------------------------------- opening

// roleOpening is what a non-Admin sees when the Assistant opens: a greeting, the facts of their day,
// and only the things their role may ask for.
func roleOpening(db *gorm.DB, actor userModel.Users) model.Response {
	resp := model.Response{Fields: fields{}, Done: true}
	msgs := []string{greetingFor(actor)}
	if me, err := guideUsecase.GetMe(actor); err == nil {
		for i, l := range me.Lines {
			if i >= 3 {
				break
			}
			if financeOnly(db, actor) && strings.Contains(l, "not on a running operation") { // the Steward has no operation to be on
				continue
			}
			msgs = append(msgs, l)
		}
		if len(me.Lines) == 0 && !financeOnly(db, actor) { // the Steward has no operation to be on
			msgs = append(msgs, "You are not on a running operation right now.")
		}
	}
	attention, fixes := roleAttention(db, actor)
	// The Guardian also sees the morning view of the store: requests, overdue returns, low stock, service due.
	if invUsecase.IsGuardian(actor) {
		lines, fix := inventoryOpening(actor)
		attention = append(lines, attention...)
		fixes = append(fix, fixes...)
	}
	// The Secretary sees the desk (meetings, overdue actions, letters waiting); everyone sees what is addressed to them.
	if secUsecase.IsSecretary(actor) {
		lines, fix := secretaryOpening(actor)
		attention = append(lines, attention...)
		fixes = append(fix, fixes...)
	}
	// A Finance holder (the Faithful Steward) gets a private morning line. Nobody else ever sees one.
	if lines, fix := financeOpening(db, actor); len(lines) > 0 {
		attention = append(lines, attention...)
		fixes = append(fix, fixes...)
	}
	if lines, fix := personalOpening(actor); len(lines) > 0 {
		attention = append(attention, lines...)
		fixes = append(fixes, fix...)
	}
	if len(attention) > 0 {
		msgs = append(msgs, "Needs your attention:")
		msgs = append(msgs, attention...)
	}
	msgs = append(msgs, "Ask me, or tap one of these:")
	resp.Messages = msgs
	resp.Menu = dedupeOptions(append(fixes, menu(db, actor)...))
	return resp
}

// roleAttention is what needs this person's attention right now, worked out from real data: a routine
// check someone asked them for, a team that has not checked in, serious incidents they can see.
func roleAttention(db *gorm.DB, actor userModel.Users) ([]string, []model.Option) {
	var lines []string
	var fixes []model.Option
	if db.Migrator().HasTable("routine_check_request_targets") && db.Migrator().HasTable("routine_check_requests") {
		var waiting int64
		db.Table("routine_check_request_targets t").
			Joins("JOIN routine_check_requests r ON r.id = t.request_id").
			Where("t.user_id = ? AND t.answered_at IS NULL AND r.created_at >= ?", actor.ID, time.Now().Add(-48*time.Hour)).Count(&waiting)
		if waiting > 0 {
			lines = append(lines, fmt.Sprintf("• %d routine check request(s) are waiting for you.", waiting))
			fixes = append(fixes, model.Option{Value: "fix-send-rc", Label: "Send a routine check now", Flow: "send-routine-check"})
		}
	}
	if canSeeTeam(db, actor) {
		if views, err := attendanceUsecase.List(actor, 0, ""); err == nil {
			lines = append(lines, fmt.Sprintf("• %d people you can see have checked in today.", len(views)))
			fixes = append(fixes, model.Option{Value: "fix-team", Label: "Who has checked in today?", Flow: "team-checkins"})
		}
	}
	if all, err := incidentUsecase.GetIncidents(actor); err == nil {
		serious := 0
		for _, i := range all {
			st := strings.ToLower(i.Status)
			if !i.Archived && (st == "open" || st == "in progress") && sevRank(i.Severity) <= 1 {
				serious++
			}
		}
		if serious > 0 {
			lines = append(lines, fmt.Sprintf("• %d serious incident(s) (high or critical) are still open.", serious))
			fixes = append(fixes, model.Option{Value: "fix-incidents", Label: "Show open incidents", Flow: "my-incidents"})
		}
	}
	return lines, fixes
}

// ---------------------------------------------------------------- Traffic zones

// canSeeZones: Traffic Unit officers, a Gideon on a running operation, and M&E.
func canSeeZones(db *gorm.DB, actor userModel.Users) bool {
	if isAdmin(actor) {
		return false
	}
	if userUsecase.CallerHasRole(actor, userModel.ROLE_TRAFFIC_UNIT) || userUsecase.CallerHasRole(actor, userModel.ROLE_MONITORING) {
		return true
	}
	return hasPlace(db, actor, func(p myPlace) bool { return p.Gideon || p.Role == "traffic_unit" })
}

func lookupZoneStatus(db *gorm.DB, actor userModel.Users, _ fields) (result, error) {
	zones, err := trafficUsecase.GetAllParkingZones(actor)
	if err != nil {
		return result{}, err
	}
	if len(zones) == 0 {
		return result{Messages: []string{"There are no parking zones yet."}}, nil
	}
	msgs := []string{fmt.Sprintf("%d parking zone(s):", len(zones))}
	for _, z := range zones {
		line := fmt.Sprintf("• %s: %d parked", z.Name, z.Occupied)
		if z.Capacity > 0 {
			line += fmt.Sprintf(" of %d", z.Capacity)
		}
		switch {
		case !z.IsOpen:
			line += " (closed)"
		case z.IsFull:
			line += " (FULL)"
			if z.FullNote != "" {
				line += ": " + z.FullNote
			}
		case z.Capacity > 0 && z.Occupied >= z.Capacity:
			line += " (at capacity)"
		}
		msgs = append(msgs, line)
	}
	return result{Messages: msgs}, nil
}
