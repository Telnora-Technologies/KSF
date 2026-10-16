package usecase

// Command Analytics: see model/analytics.go for exactly how every number is defined.

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/analytics/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

const (
	lateGrace    = 15 * time.Minute
	maxRangeDays = 92
	maxListed    = 40
)

var roleLabels = map[string]string{
	"surveillance": "Surveillance", "access_control": "Access Control", "traffic_unit": "Traffic Unit",
	"crowd_control": "Crowd Control", "quick_response": "QRF", "transport_lead": "Transport Lead",
	"transport_dispatcher": "Transport Dispatcher", "transport_coordinator": "Transport Coordinator",
	"transport_conductor": "Transport Conductor", "gideon": "Gideon",
}

func roleLabel(role string) string {
	if l, ok := roleLabels[role]; ok {
		return l
	}
	return strings.ReplaceAll(role, "_", " ")
}

// ---------------------------------------------------------------- the range

type dayRange struct {
	from, to string
	days     int
}

func parseDay(s string) (time.Time, error) {
	return time.ParseInLocation("2006-01-02", s, timeutil.WAT)
}

func dayText(t time.Time) string { return t.Format("2006-01-02") }

// resolveRange turns the screen's choice into whole Nigerian days. It also gives the words for it.
func resolveRange(in model.Request, now time.Time) (cur, prev dayRange, label string, err error) {
	today := time.Date(now.In(timeutil.WAT).Year(), now.In(timeutil.WAT).Month(), now.In(timeutil.WAT).Day(), 0, 0, 0, 0, timeutil.WAT)
	from, to := today, today
	switch in.Period {
	case "yesterday":
		from, to = today.AddDate(0, 0, -1), today.AddDate(0, 0, -1)
		label = "Yesterday"
	case "7d":
		from = today.AddDate(0, 0, -6)
		label = "The last 7 days"
	case "30d":
		from = today.AddDate(0, 0, -29)
		label = "The last 30 days"
	case "custom":
		f, e1 := parseDay(in.From)
		t, e2 := parseDay(in.To)
		if e1 != nil || e2 != nil {
			return cur, prev, "", errors.New("choose a start and an end date")
		}
		if t.Before(f) {
			return cur, prev, "", errors.New("the end date is before the start date")
		}
		if f.After(today) {
			return cur, prev, "", errors.New("that period has not started yet")
		}
		if t.After(today) {
			t = today
		}
		from, to = f, t
		if from.Equal(to) {
			label = from.Format("2 Jan 2006")
		} else {
			label = from.Format("2 Jan") + " to " + to.Format("2 Jan 2006")
		}
	default:
		label = "Today"
	}
	days := int(to.Sub(from).Hours()/24) + 1
	if days > maxRangeDays {
		return cur, prev, "", fmt.Errorf("choose at most %d days at a time", maxRangeDays)
	}
	cur = dayRange{dayText(from), dayText(to), days}
	pTo := from.AddDate(0, 0, -1)
	pFrom := pTo.AddDate(0, 0, -(days - 1))
	prev = dayRange{dayText(pFrom), dayText(pTo), days}
	return cur, prev, label, nil
}

// eachDay lists the days from..to inclusive.
func eachDay(from, to string) []string {
	f, e1 := parseDay(from)
	t, e2 := parseDay(to)
	if e1 != nil || e2 != nil || t.Before(f) {
		return nil
	}
	var out []string
	for d := f; !d.After(t) && len(out) <= maxRangeDays+1; d = d.AddDate(0, 0, 1) {
		out = append(out, dayText(d))
	}
	return out
}

// ---------------------------------------------------------------- what is measured

type opInfo struct {
	ID        uint
	Name      string
	Status    string
	EventDate string
	EndDate   *string
	StartTime string
	GideonID  uint
}

func (o opInfo) lastDay() string {
	if o.EndDate != nil && *o.EndDate != "" && *o.EndDate > o.EventDate {
		return *o.EndDate
	}
	return o.EventDate
}

type member struct {
	UserID uint
	Role   string
	Name   string
}

type teamAgg struct {
	rostered, present, late int
	missing                 []model.Person
}

type opAgg struct {
	rostered, present, late    int
	routineSent, routineWanted int
	incidents, open            int
	missing                    []model.Person
}

type incAgg struct {
	total, open, serious int
	bySeverity           map[string]int
	byStatus             map[string]int
	byType               map[string]int
	buckets              [5]int
	respSum, respN       float64
	resolveSum, resolveN float64
	daily                map[string]*model.DayPoint
	openList             []model.IncidentRow
	perOp                map[uint]*[2]int // total, open
}

type stats struct {
	ops        []opInfo
	daily      map[string]*model.DayPoint
	rostered   int
	present    int
	late       int
	teams      map[string]*teamAgg
	perOp      map[uint]*opAgg
	hourly     [24]int
	rSent      int
	rWanted    int
	rIssues    int
	rMissing   []model.Person
	missingAll []model.Person
	inc        incAgg
	onDuty     int
}

type filters struct {
	opID uint
	role string
}

func personName(first, last string) string {
	n := strings.TrimSpace(first + " " + last)
	if n == "" {
		return "Unknown"
	}
	return n
}

func compute(db *gorm.DB, from, to string, f filters, detail bool, now time.Time) stats {
	st := stats{daily: map[string]*model.DayPoint{}, teams: map[string]*teamAgg{}, perOp: map[uint]*opAgg{},
		inc: incAgg{bySeverity: map[string]int{}, byStatus: map[string]int{}, byType: map[string]int{}, perOp: map[uint]*[2]int{}}}
	days := eachDay(from, to)
	for _, d := range days {
		st.daily[d] = &model.DayPoint{Day: d}
	}

	// --- the operations that counted in this range
	q := db.Table("operations").Select("id, name, status, event_date, end_date, start_time, gideon_id").
		Where("status IN ?", []string{"active", "completed", "archived"}).
		Where("event_date <= ? AND COALESCE(NULLIF(end_date, ''), event_date) >= ?", to, from).Order("event_date DESC, id DESC").Limit(200)
	if f.opID != 0 {
		q = q.Where("id = ?", f.opID)
	}
	q.Scan(&st.ops)
	opNames := map[uint]string{}
	opIDs := make([]uint, 0, len(st.ops))
	for _, o := range st.ops {
		opNames[o.ID] = o.Name
		opIDs = append(opIDs, o.ID)
		st.perOp[o.ID] = &opAgg{}
	}

	// --- who was expected: the roster, and the Gideon
	roster := map[uint][]member{}
	if len(opIDs) > 0 {
		var rows []struct {
			OperationID uint
			UserID      uint
			Role        string
			Firstname   string
			Lastname    string
		}
		db.Raw(`SELECT s.operation_id AS operation_id, s.user_id AS user_id, s.role AS role, u.firstname AS firstname, u.lastname AS lastname
			FROM special_role_assignments s JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL
			WHERE s.operation_id IN ?`, opIDs).Scan(&rows)
		onRoster := map[[2]uint]bool{}
		for _, r := range rows {
			roster[r.OperationID] = append(roster[r.OperationID], member{r.UserID, r.Role, personName(r.Firstname, r.Lastname)})
			onRoster[[2]uint{r.OperationID, r.UserID}] = true
		}
		for _, o := range st.ops {
			if o.GideonID == 0 || onRoster[[2]uint{o.ID, o.GideonID}] {
				continue
			}
			var g struct{ Firstname, Lastname string }
			db.Raw(`SELECT firstname AS firstname, lastname AS lastname FROM users WHERE id = ? AND deleted_at IS NULL`, o.GideonID).Scan(&g)
			if g.Firstname != "" || g.Lastname != "" {
				roster[o.ID] = append(roster[o.ID], member{o.GideonID, "gideon", personName(g.Firstname, g.Lastname)})
			}
		}
		if f.role != "" {
			for id, ms := range roster {
				kept := ms[:0:0]
				for _, m := range ms {
					if m.Role == f.role {
						kept = append(kept, m)
					}
				}
				roster[id] = kept
			}
		}
	}

	// --- who checked in, and who sent a routine check
	type attRow struct {
		UserID       uint
		OperationID  uint
		Day          string
		CheckedInAt  time.Time
		CheckedOutAt *time.Time
		First        bool // this is the day the person checked in (late and the hour are measured on it)
	}
	att := map[[3]string]attRow{}
	var attRows []attRow
	rc := map[[3]string]bool{}
	if len(opIDs) > 0 {
		// A check-in belongs to the OPERATION (one check-in, one check-out), so the person counts as present
		// on every day of the operation from the day they checked in until the day they checked out (or the
		// operation's last day), not only on the day of the check-in.
		lastDayOf := map[uint]string{}
		for _, o := range st.ops {
			lastDayOf[o.ID] = o.lastDay()
		}
		db.Table("attendances").Select("user_id, operation_id, day, checked_in_at, checked_out_at").
			Where("day <= ? AND operation_id IN ?", to, opIDs).Scan(&attRows)
		for _, a := range attRows {
			end := lastDayOf[a.OperationID]
			if a.CheckedOutAt != nil {
				if out := a.CheckedOutAt.In(timeutil.WAT).Format("2006-01-02"); out < end || end == "" {
					end = out
				}
			}
			if end == "" || end < a.Day {
				end = a.Day
			}
			first, last := a.Day, end
			if first < from {
				first = from
			}
			if last > to {
				last = to
			}
			for _, d := range eachDay(first, last) {
				key := [3]string{idKey(a.UserID), idKey(a.OperationID), d}
				row := a
				row.First = d == a.Day
				if old, seen := att[key]; seen && old.First && !row.First {
					continue
				}
				att[key] = row
			}
		}
		if db.Migrator().HasTable("routine_checks") {
			var rcRows []struct {
				UserID      uint
				OperationID uint
				Day         string
				Status      string
			}
			db.Table("routine_checks").Select("user_id, operation_id, day, status").
				Where("day >= ? AND day <= ? AND operation_id IN ?", from, to, opIDs).Scan(&rcRows)
			for _, r := range rcRows {
				rc[[3]string{idKey(r.UserID), idKey(r.OperationID), r.Day}] = true
				if r.Status == "issue" {
					st.rIssues++
				}
			}
		}
	}

	todayKey := now.In(timeutil.WAT).Format("2006-01-02")
	seenOnDuty := map[uint]bool{}
	for _, o := range st.ops {
		start := o.EventDate
		if from > start {
			start = from
		}
		end := o.lastDay()
		if to < end {
			end = to
		}
		agg := st.perOp[o.ID]
		// distinct people (a person on two teams is one person for the operation total)
		distinct := map[uint]member{}
		for _, m := range roster[o.ID] {
			if _, ok := distinct[m.UserID]; !ok {
				distinct[m.UserID] = m
			}
		}
		for _, d := range eachDay(start, end) {
			dp := st.daily[d]
			if dp == nil {
				continue
			}
			var threshold time.Time
			hasStart := false
			if o.StartTime != "" {
				if t, err := time.ParseInLocation("2006-01-02 15:04", d+" "+o.StartTime, timeutil.WAT); err == nil {
					threshold, hasStart = t.Add(lateGrace), true
				}
			}
			for uid, m := range distinct {
				st.rostered++
				agg.rostered++
				dp.Rostered++
				st.rWanted++
				agg.routineWanted++
				dp.RoutineExpected++
				a, here := att[[3]string{idKey(uid), idKey(o.ID), d}]
				late := false
				if here {
					st.present++
					agg.present++
					dp.Present++
					if a.First {
						st.hourly[a.CheckedInAt.In(timeutil.WAT).Hour()]++
					}
					if hasStart && a.First && a.CheckedInAt.After(threshold) {
						late = true
						st.late++
						agg.late++
						dp.Late++
					}
					if d == todayKey && a.CheckedOutAt == nil && !seenOnDuty[uid] {
						seenOnDuty[uid] = true
					}
				}
				if rc[[3]string{idKey(uid), idKey(o.ID), d}] {
					st.rSent++
					agg.routineSent++
					dp.RoutineSent++
				}
				if detail && d == to && !here {
					p := model.Person{ID: uid, Name: m.Name, Operation: o.Name, Role: m.Role}
					agg.missing = append(agg.missing, p)
					st.missingAll = append(st.missingAll, p)
				}
				if detail && d == to && !rc[[3]string{idKey(uid), idKey(o.ID), d}] {
					st.rMissing = append(st.rMissing, model.Person{ID: uid, Name: m.Name, Operation: o.Name, Role: m.Role})
				}
				_ = late
			}
			// teams: one count per (person, team)
			for _, m := range roster[o.ID] {
				t := st.teams[m.Role]
				if t == nil {
					t = &teamAgg{}
					st.teams[m.Role] = t
				}
				t.rostered++
				a, here := att[[3]string{idKey(m.UserID), idKey(o.ID), d}]
				if here {
					t.present++
					if hasStart && a.First && a.CheckedInAt.After(threshold) {
						t.late++
					}
				} else if detail && d == to {
					t.missing = append(t.missing, model.Person{ID: m.UserID, Name: m.Name, Operation: o.Name, Role: m.Role})
				}
			}
		}
	}
	if from <= todayKey && todayKey <= to {
		st.onDuty = len(seenOnDuty)
		// someone checked in today and not yet out, counted once; people outside the roster do not count
	}

	// --- incidents
	if db.Migrator().HasTable("incidents") {
		fromT, _ := parseDay(from)
		toT, _ := parseDay(to)
		toT = toT.AddDate(0, 0, 1)
		var rows []struct {
			ID           uint
			Title        string
			Type         string
			Severity     string
			Status       string
			OperationID  *uint
			CreatedAt    time.Time
			TimeAccepted *time.Time
			TimeResolved *time.Time
		}
		iq := db.Table("incidents").Select("id, title, type, severity, status, operation_id, created_at, time_accepted, time_resolved").
			Where("created_at >= ? AND created_at < ?", fromT, toT)
		if f.opID != 0 {
			iq = iq.Where("operation_id = ?", f.opID)
		}
		iq.Order("created_at DESC").Limit(5000).Scan(&rows)
		missingNames := map[uint]bool{}
		for _, r := range rows {
			if r.OperationID != nil {
				if _, ok := opNames[*r.OperationID]; !ok {
					missingNames[*r.OperationID] = true
				}
			}
		}
		if len(missingNames) > 0 {
			ids := make([]uint, 0, len(missingNames))
			for id := range missingNames {
				ids = append(ids, id)
			}
			var extra []struct {
				ID   uint
				Name string
			}
			db.Table("operations").Select("id, name").Where("id IN ?", ids).Scan(&extra)
			for _, e := range extra {
				opNames[e.ID] = e.Name
			}
		}
		for _, r := range rows {
			sev := strings.ToLower(strings.TrimSpace(r.Severity))
			switch sev {
			case "moderate":
				sev = "medium"
			case "critical", "high", "medium", "low":
			default:
				sev = "other"
			}
			status := strings.ToLower(strings.TrimSpace(r.Status))
			isOpen := status == "open" || status == "in progress"
			st.inc.total++
			st.inc.bySeverity[sev]++
			st.inc.byStatus[prettyStatus(status)]++
			if isOpen {
				st.inc.open++
			}
			if sev == "critical" || sev == "high" {
				st.inc.serious++
			}
			typ := strings.TrimSpace(r.Type)
			if typ == "" {
				typ = "Not stated"
			}
			st.inc.byType[typ]++
			day := r.CreatedAt.In(timeutil.WAT).Format("2006-01-02")
			if dp := st.daily[day]; dp != nil {
				dp.Incidents++
				switch sev {
				case "critical":
					dp.Critical++
					dp.Serious++
				case "high":
					dp.High++
					dp.Serious++
				case "medium":
					dp.Medium++
				case "low":
					dp.Low++
				}
			}
			if r.OperationID != nil {
				c := st.inc.perOp[*r.OperationID]
				if c == nil {
					c = &[2]int{}
					st.inc.perOp[*r.OperationID] = c
				}
				c[0]++
				if isOpen {
					c[1]++
				}
			}
			if r.TimeAccepted != nil && !r.TimeAccepted.Before(r.CreatedAt) {
				m := r.TimeAccepted.Sub(r.CreatedAt).Minutes()
				st.inc.respSum += m
				st.inc.respN++
				switch {
				case m < 5:
					st.inc.buckets[0]++
				case m < 15:
					st.inc.buckets[1]++
				case m < 30:
					st.inc.buckets[2]++
				case m < 60:
					st.inc.buckets[3]++
				default:
					st.inc.buckets[4]++
				}
			}
			if r.TimeResolved != nil && !r.TimeResolved.Before(r.CreatedAt) {
				st.inc.resolveSum += r.TimeResolved.Sub(r.CreatedAt).Minutes()
				st.inc.resolveN++
			}
			if detail && isOpen {
				opn := ""
				if r.OperationID != nil {
					opn = opNames[*r.OperationID]
				}
				title := strings.TrimSpace(r.Title)
				if title == "" {
					title = typ
				}
				st.inc.openList = append(st.inc.openList, model.IncidentRow{
					ID: r.ID, Title: title, Type: typ, Severity: sev, Status: prettyStatus(status), Operation: opn,
					CreatedAt: r.CreatedAt.In(timeutil.WAT).Format("2 Jan, 3:04 pm"), MinutesOpen: int(now.Sub(r.CreatedAt).Minutes()),
				})
			}
		}
	}
	return st
}

func idKey(id uint) string { return fmt.Sprintf("%d", id) }

func prettyStatus(s string) string {
	switch s {
	case "":
		return "Not set"
	case "in progress":
		return "In progress"
	}
	return strings.ToUpper(s[:1]) + s[1:]
}

func rate(num, den int) float64 {
	if den <= 0 {
		return 0
	}
	return float64(num) / float64(den) * 100
}

func sevRank(s string) int {
	switch s {
	case "critical":
		return 0
	case "high":
		return 1
	case "medium":
		return 2
	case "low":
		return 3
	}
	return 4
}

// ---------------------------------------------------------------- the report

// Overview builds the report for an Admin.
func Overview(actor userModel.Users, in model.Request) (model.Overview, error) {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return model.Overview{}, errors.New("analytics is for Admin only")
	}
	now := time.Now()
	cur, prev, label, err := resolveRange(in, now)
	if err != nil {
		return model.Overview{}, err
	}
	db := database.GetDB()
	f := filters{opID: in.OperationID, role: strings.TrimSpace(in.Role)}
	if f.role != "" {
		if _, ok := roleLabels[f.role]; !ok {
			return model.Overview{}, errors.New("unknown team")
		}
	}
	a := compute(db, cur.from, cur.to, f, true, now)
	b := compute(db, prev.from, prev.to, f, false, now)

	todayKey := now.In(timeutil.WAT).Format("2006-01-02")
	out := model.Overview{
		Range: model.Range{From: cur.from, To: cur.to, Days: cur.days, Label: label, PrevFrom: prev.from, PrevTo: prev.to,
			IncludesToday: cur.from <= todayKey && todayKey <= cur.to},
		Filters:     model.Filters{OperationID: f.opID, Role: f.role},
		GeneratedAt: now.In(timeutil.WAT).Format("3:04 pm"),
		OnDutyNow:   a.onDuty,
		HasData:     len(a.ops) > 0 || a.inc.total > 0,
		Hourly:      a.hourly[:],
	}
	days := eachDay(cur.from, cur.to)
	for _, d := range days {
		out.Daily = append(out.Daily, *a.daily[d])
	}

	// operations to choose from (not narrowed by the choice itself)
	var opts []model.OperationOption
	db.Table("operations").Select("id, name").
		Where("status IN ?", []string{"active", "completed", "archived"}).
		Where("event_date <= ? AND COALESCE(NULLIF(end_date, ''), event_date) >= ?", cur.to, cur.from).Order("event_date DESC, id DESC").Limit(60).Scan(&opts)
	out.OperationOptions = opts
	if opts == nil {
		out.OperationOptions = []model.OperationOption{}
	}
	var roles []string
	db.Table("special_role_assignments").Distinct().Pluck("role", &roles)
	sort.Strings(roles)
	out.RoleOptions = []model.RoleOption{}
	for _, r := range roles {
		out.RoleOptions = append(out.RoleOptions, model.RoleOption{Role: r, Label: roleLabel(r)})
	}

	// --- KPIs
	series := func(pick func(model.DayPoint) float64) []float64 {
		s := make([]float64, 0, len(out.Daily))
		for _, d := range out.Daily {
			s = append(s, pick(d))
		}
		return s
	}
	kpi := func(id, title, format, better string, v, p float64, hasV, hasP bool, detail string, sr []float64) model.KPI {
		return model.KPI{ID: id, Title: title, Value: v, Prev: p, HasPrev: hasP, HasValue: hasV, Format: format, Better: better, Detail: detail, Series: sr}
	}
	out.KPIs = append(out.KPIs,
		kpi("attendance", "Attendance", "percent", "up", rate(a.present, a.rostered), rate(b.present, b.rostered), a.rostered > 0, b.rostered > 0,
			fmt.Sprintf("%d of %d checked in", a.present, a.rostered), series(func(d model.DayPoint) float64 { return rate(d.Present, d.Rostered) })),
		kpi("missed", "Not checked in", "count", "down", float64(a.rostered-a.present), float64(b.rostered-b.present), a.rostered > 0, b.rostered > 0,
			fmt.Sprintf("of %d expected", a.rostered), series(func(d model.DayPoint) float64 { return float64(d.Rostered - d.Present) })),
		kpi("late", "Late check-ins", "count", "down", float64(a.late), float64(b.late), a.present > 0, b.present > 0,
			fmt.Sprintf("%.0f%% of those who checked in", rate(a.late, a.present)), series(func(d model.DayPoint) float64 { return float64(d.Late) })),
		kpi("routine", "Routine checks", "percent", "up", rate(a.rSent, a.rWanted), rate(b.rSent, b.rWanted), a.rWanted > 0, b.rWanted > 0,
			fmt.Sprintf("%d of %d sent", a.rSent, a.rWanted), series(func(d model.DayPoint) float64 { return rate(d.RoutineSent, d.RoutineExpected) })),
		kpi("incidents", "Incidents", "count", "down", float64(a.inc.total), float64(b.inc.total), true, true,
			fmt.Sprintf("%d still open", a.inc.open), series(func(d model.DayPoint) float64 { return float64(d.Incidents) })),
		kpi("serious", "Serious incidents", "count", "down", float64(a.inc.serious), float64(b.inc.serious), true, true,
			"critical and high", series(func(d model.DayPoint) float64 { return float64(d.Serious) })),
		kpi("response", "Response time", "minutes", "down", avg(a.inc.respSum, a.inc.respN), avg(b.inc.respSum, b.inc.respN), a.inc.respN > 0, b.inc.respN > 0,
			"incident filed to accepted", nil),
		kpi("operations", "Operations", "count", "up", float64(len(a.ops)), float64(len(b.ops)), true, true, "running in this period", nil),
	)
	if out.Range.IncludesToday {
		out.KPIs = append(out.KPIs, kpi("onduty", "On duty now", "count", "up", float64(a.onDuty), 0, true, false, "checked in, not yet out", nil))
	}

	// --- teams
	roleKeys := make([]string, 0, len(a.teams))
	for r := range a.teams {
		roleKeys = append(roleKeys, r)
	}
	for _, r := range roleKeys {
		t := a.teams[r]
		miss := t.missing
		if len(miss) > maxListed {
			miss = miss[:maxListed]
		}
		out.Teams = append(out.Teams, model.TeamRow{Role: r, Label: roleLabel(r), Rostered: t.rostered, Present: t.present,
			Rate: rate(t.present, t.rostered), Late: t.late, Missing: nonNilPeople(miss)})
	}
	sort.Slice(out.Teams, func(i, j int) bool {
		if out.Teams[i].Rate != out.Teams[j].Rate {
			return out.Teams[i].Rate < out.Teams[j].Rate
		}
		return out.Teams[i].Label < out.Teams[j].Label
	})
	if out.Teams == nil {
		out.Teams = []model.TeamRow{}
	}

	// --- operations
	gideonNames := map[uint]string{}
	for _, o := range a.ops {
		if o.GideonID != 0 {
			var g struct{ Firstname, Lastname string }
			db.Raw(`SELECT firstname AS firstname, lastname AS lastname FROM users WHERE id = ?`, o.GideonID).Scan(&g)
			gideonNames[o.GideonID] = personName(g.Firstname, g.Lastname)
		}
	}
	for _, o := range a.ops {
		g := a.perOp[o.ID]
		inc := a.inc.perOp[o.ID]
		row := model.OperationRow{ID: o.ID, Name: o.Name, Status: o.Status, Gideon: gideonNames[o.GideonID], Rostered: g.rostered, Present: g.present,
			Rate: rate(g.present, g.rostered), Late: g.late, RoutineRate: rate(g.routineSent, g.routineWanted), HasRoutineRate: g.routineWanted > 0,
			Missing: nonNilPeople(capPeople(g.missing))}
		if inc != nil {
			row.Incidents, row.OpenIncidents = inc[0], inc[1]
		}
		out.Operations = append(out.Operations, row)
	}
	if out.Operations == nil {
		out.Operations = []model.OperationRow{}
	}

	// --- incidents
	out.Incidents = model.Incidents{Total: a.inc.total, Open: a.inc.open, Serious: a.inc.serious,
		BySeverity: ordered(a.inc.bySeverity, []string{"critical", "high", "medium", "low", "other"}),
		ByStatus:   ordered(a.inc.byStatus, nil), ByType: topCounts(a.inc.byType, 6),
		AvgResponseMin: avg(a.inc.respSum, a.inc.respN), HasResponse: a.inc.respN > 0,
		AvgResolveMin: avg(a.inc.resolveSum, a.inc.resolveN), HasResolve: a.inc.resolveN > 0}
	labels := []string{"under 5 min", "5 to 15 min", "15 to 30 min", "30 to 60 min", "over an hour"}
	for i, l := range labels {
		out.Incidents.ResponseBuckets = append(out.Incidents.ResponseBuckets, model.Count{Label: l, Count: a.inc.buckets[i]})
	}
	sort.SliceStable(a.inc.openList, func(i, j int) bool {
		x, y := a.inc.openList[i], a.inc.openList[j]
		if sevRank(x.Severity) != sevRank(y.Severity) {
			return sevRank(x.Severity) < sevRank(y.Severity)
		}
		return x.MinutesOpen > y.MinutesOpen
	})
	if len(a.inc.openList) > 10 {
		a.inc.openList = a.inc.openList[:10]
	}
	out.Incidents.OpenList = a.inc.openList
	if out.Incidents.OpenList == nil {
		out.Incidents.OpenList = []model.IncidentRow{}
	}

	// --- routine checks
	out.Routine = model.Routine{Compliance: rate(a.rSent, a.rWanted), HasCompliance: a.rWanted > 0, Sent: a.rSent, Expected: a.rWanted,
		Issues: a.rIssues, Missing: nonNilPeople(capPeople(a.rMissing))}

	out.Refused = refusedAttempts(db, cur.from, cur.to, f)

	out.Insights = insights(out, a, b, labelOrToday(label))
	if out.Refused.Total > 0 {
		lvl := "warn"
		who := fmt.Sprintf("%d people", out.Refused.People)
		if out.Refused.People == 1 {
			who = "1 person"
		}
		txt := fmt.Sprintf("%d check-in attempts were turned away (%s) because they were outside the venue, with a weak GPS signal, a fake location or not on their registered phone.", out.Refused.Total, who)
		if out.Refused.Total == 1 {
			txt = "1 check-in attempt was turned away because it was outside the venue, with a weak GPS signal, a fake location or not on the registered phone."
		}
		for _, p := range out.Refused.List {
			n := 0
			for _, q := range out.Refused.List {
				if q.UserID == p.UserID {
					n++
				}
			}
			if n >= 3 {
				lvl = "bad"
				txt += " " + p.Name + " was turned away " + fmt.Sprint(n) + " times."
				break
			}
		}
		out.Insights = append(out.Insights, model.Insight{Level: lvl, Text: txt})
	}
	return out, nil
}

var refusedReasonLabel = map[string]string{
	"outside_venue": "outside the venue", "weak_signal": "weak GPS signal", "mock_location": "fake location", "wrong_phone": "not their registered phone",
	"no_venue": "no venue set for the operation",
}

// refusedAttempts lists the check-ins and check-outs the server turned away in the period
// (newest first, at most 30 shown), for the Admin to see who is trying from where.
func refusedAttempts(db *gorm.DB, from, to string, f filters) model.Refused {
	out := model.Refused{ByReason: []model.Count{}, List: []model.RefusedAttempt{}}
	start, e1 := time.ParseInLocation("2006-01-02", from, timeutil.WAT)
	end, e2 := time.ParseInLocation("2006-01-02", to, timeutil.WAT)
	if e1 != nil || e2 != nil {
		return out
	}
	end = end.AddDate(0, 0, 1)
	q := db.Table("check_attempts").
		Select("check_attempts.user_id AS user_id, users.firstname AS firstname, users.lastname AS lastname, COALESCE(operations.name, '') AS operation, "+
			"check_attempts.kind AS kind, check_attempts.reason AS reason, check_attempts.message AS message, check_attempts.distance_m AS distance_m, check_attempts.created_at AS created_at").
		Joins("JOIN users ON users.id = check_attempts.user_id").
		Joins("LEFT JOIN operations ON operations.id = check_attempts.operation_id").
		Where("check_attempts.created_at >= ? AND check_attempts.created_at < ?", start, end).
		// Rows turned away by the retired fingerprint rule (not_verified) are not listed; wrong_phone (the one-device rule) is.
		Where("check_attempts.reason NOT IN ?", []string{"not_verified"})
	if f.opID != 0 {
		q = q.Where("check_attempts.operation_id = ?", f.opID)
	}
	var rows []struct {
		UserID    uint
		Firstname string
		Lastname  string
		Operation string
		Kind      string
		Reason    string
		Message   string
		DistanceM *float64
		CreatedAt time.Time
	}
	if err := q.Order("check_attempts.created_at DESC").Limit(500).Scan(&rows).Error; err != nil {
		return out
	}
	people := map[uint]bool{}
	byReason := map[string]int{}
	// A wrong-phone row can be reset only while the phone it was refused against is still the registered one:
	// once the Admin resets (row removed) or the person registers a newer phone, the button goes away.
	registered := map[uint]time.Time{}
	var devs []struct {
		UserID       uint
		RegisteredAt time.Time
	}
	if err := db.Table("user_devices").Select("user_id, registered_at").Scan(&devs).Error; err == nil {
		for _, d := range devs {
			registered[d.UserID] = d.RegisteredAt
		}
	}
	for _, r := range rows {
		out.Total++
		people[r.UserID] = true
		label := refusedReasonLabel[r.Reason]
		if label == "" {
			label = r.Reason
		}
		byReason[label]++
		if len(out.List) < 30 {
			d := 0.0
			if r.DistanceM != nil {
				d = *r.DistanceM
			}
			out.List = append(out.List, model.RefusedAttempt{UserID: r.UserID, Name: personName(r.Firstname, r.Lastname), Operation: r.Operation,
				Kind: r.Kind, Reason: label, Message: r.Message, DistanceM: d, When: r.CreatedAt.In(timeutil.WAT).Format("2 Jan, 3:04 pm"),
					CanReset: r.Reason == "wrong_phone" && !registered[r.UserID].IsZero() && !registered[r.UserID].After(r.CreatedAt)})
		}
	}
	out.People = len(people)
	out.ByReason = ordered(byReason, nil)
	return out
}

func labelOrToday(l string) string { return l }

func avg(sum, n float64) float64 {
	if n == 0 {
		return 0
	}
	return sum / n
}

func capPeople(p []model.Person) []model.Person {
	if len(p) > maxListed {
		return p[:maxListed]
	}
	return p
}

func nonNilPeople(p []model.Person) []model.Person {
	if p == nil {
		return []model.Person{}
	}
	return p
}

func ordered(m map[string]int, first []string) []model.Count {
	out := []model.Count{}
	seen := map[string]bool{}
	for _, k := range first {
		if n := m[k]; n > 0 {
			out = append(out, model.Count{Label: k, Count: n})
			seen[k] = true
		}
	}
	var rest []string
	for k := range m {
		if !seen[k] {
			rest = append(rest, k)
		}
	}
	sort.Slice(rest, func(i, j int) bool {
		if m[rest[i]] != m[rest[j]] {
			return m[rest[i]] > m[rest[j]]
		}
		return rest[i] < rest[j]
	})
	for _, k := range rest {
		out = append(out, model.Count{Label: k, Count: m[k]})
	}
	return out
}

func topCounts(m map[string]int, n int) []model.Count {
	all := ordered(m, nil)
	if len(all) > n {
		all = all[:n]
	}
	return all
}

// ---------------------------------------------------------------- insights in plain words

func insights(o model.Overview, a, b stats, label string) []model.Insight {
	var out []model.Insight
	add := func(level, text string) { out = append(out, model.Insight{Level: level, Text: text}) }
	if !o.HasData {
		add("info", "No operation was running in this period, so there is nothing to measure yet.")
		return out
	}
	period := strings.ToLower(label)
	if a.rostered > 0 {
		r := rate(a.present, a.rostered)
		line := fmt.Sprintf("Attendance is %.0f%% (%d of %d expected people checked in).", r, a.present, a.rostered)
		switch {
		case b.rostered > 0 && r-rate(b.present, b.rostered) <= -5:
			add("warn", fmt.Sprintf("%s It is %.0f points lower than the period before.", line, rate(b.present, b.rostered)-r))
		case b.rostered > 0 && r-rate(b.present, b.rostered) >= 5:
			add("good", fmt.Sprintf("%s It is %.0f points better than the period before.", line, r-rate(b.present, b.rostered)))
		case r < 70:
			add("bad", line)
		default:
			add("info", line)
		}
	}
	if len(o.Teams) > 0 {
		w := o.Teams[0]
		if w.Rostered >= 3 && w.Rate < 70 {
			add("warn", fmt.Sprintf("%s has the lowest attendance, %.0f%% (%d of %d).", w.Label, w.Rate, w.Present, w.Rostered))
		}
	}
	if o.Range.IncludesToday {
		for _, op := range o.Operations {
			if op.Status == "active" && op.Rostered >= 3 && op.Present == 0 && o.Range.Days == 1 {
				add("bad", fmt.Sprintf("Nobody has checked in on %s yet, with %d people expected.", op.Name, op.Rostered))
			}
		}
	}
	if a.inc.serious > 0 {
		open := 0
		for _, i := range a.inc.openList {
			if i.Severity == "critical" || i.Severity == "high" {
				open++
			}
		}
		if open > 0 {
			add("bad", fmt.Sprintf("%d serious incident(s) are still open. The oldest has waited %d minutes.", open, oldestOpen(a.inc.openList)))
		} else {
			add("info", fmt.Sprintf("%d serious incident(s) %s, none still open.", a.inc.serious, period))
		}
	} else if a.inc.total == 0 {
		add("good", "No incidents were reported.")
	}
	if a.inc.respN > 0 && avg(a.inc.respSum, a.inc.respN) > 30 {
		add("warn", fmt.Sprintf("Incidents wait %.0f minutes on average before someone accepts them.", avg(a.inc.respSum, a.inc.respN)))
	}
	if a.rWanted > 0 && rate(a.rSent, a.rWanted) < 60 {
		add("warn", fmt.Sprintf("Only %.0f%% of expected routine checks were sent.", rate(a.rSent, a.rWanted)))
	}
	if a.rIssues > 0 {
		add("info", fmt.Sprintf("%d routine check(s) reported an issue.", a.rIssues))
	}
	if a.present >= 5 && rate(a.late, a.present) >= 25 {
		add("warn", fmt.Sprintf("%.0f%% of check-ins were more than 15 minutes after the start time.", rate(a.late, a.present)))
	}
	peak, peakN := -1, 0
	for h, n := range a.hourly {
		if n > peakN {
			peak, peakN = h, n
		}
	}
	if peak >= 0 && a.present >= 5 {
		add("info", fmt.Sprintf("Most check-ins happen around %s.", hourText(peak)))
	}
	return out
}

func oldestOpen(rows []model.IncidentRow) int {
	m := 0
	for _, r := range rows {
		if (r.Severity == "critical" || r.Severity == "high") && r.MinutesOpen > m {
			m = r.MinutesOpen
		}
	}
	return m
}

func hourText(h int) string {
	t := time.Date(2000, 1, 1, h, 0, 0, 0, time.UTC)
	return t.Format("3 pm")
}
